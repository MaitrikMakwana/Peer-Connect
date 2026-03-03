import math
from datetime import datetime
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from control_plane.models import Job, Provider, Wallet, JobMetrics, Transaction
from control_plane.config import PLATFORM_FEE_PERCENT


async def calculate_and_settle_billing(job: Job, db: AsyncSession):
    """
    Calculate billing for a completed job and update wallets.
    Called after a job transitions to COMPLETED.
    """
    if not job.started_at or not job.finished_at:
        return

    # Fetch provider
    provider_result = await db.execute(select(Provider).where(Provider.id == job.provider_id))
    provider = provider_result.scalar_one_or_none()
    if not provider:
        return

    # Runtime calculation
    runtime_seconds = (job.finished_at - job.started_at).total_seconds()
    runtime_minutes = math.ceil(runtime_seconds / 60)

    # Cost calculation
    cpu_cost = runtime_minutes * job.req_cpu_cores * provider.price_cpu_per_min
    ram_cost = runtime_minutes * job.req_ram_mb * provider.price_ram_mb_per_min
    gpu_cost = 0.0
    billed_gpu_minutes = 0.0
    if job.needs_gpu and provider.price_gpu_per_min:
        gpu_cost = runtime_minutes * provider.price_gpu_per_min
        billed_gpu_minutes = float(runtime_minutes)

    total_cost = cpu_cost + ram_cost + gpu_cost
    platform_fee = round(total_cost * (PLATFORM_FEE_PERCENT / 100), 6)
    provider_earnings = round(total_cost - platform_fee, 6)
    total_cost = round(total_cost, 6)

    # Save metrics
    metrics = JobMetrics(
        job_id=job.id,
        runtime_seconds=runtime_seconds,
        billed_cpu_core_minutes=float(runtime_minutes * job.req_cpu_cores),
        billed_ram_mb_minutes=float(runtime_minutes * job.req_ram_mb),
        billed_gpu_minutes=billed_gpu_minutes,
        total_cost_credits=total_cost,
    )
    db.add(metrics)

    # Debit consumer wallet
    consumer_wallet_result = await db.execute(
        select(Wallet).where(Wallet.user_id == job.consumer_user_id)
    )
    consumer_wallet = consumer_wallet_result.scalar_one_or_none()
    if consumer_wallet:
        consumer_wallet.balance_credits = round(consumer_wallet.balance_credits - total_cost, 6)
        consumer_wallet.updated_at = datetime.utcnow()

    # Credit provider wallet
    provider_wallet_result = await db.execute(
        select(Wallet).where(Wallet.user_id == provider.user_id)
    )
    provider_wallet = provider_wallet_result.scalar_one_or_none()
    if provider_wallet:
        provider_wallet.balance_credits = round(provider_wallet.balance_credits + provider_earnings, 6)
        provider_wallet.updated_at = datetime.utcnow()

    # Record transaction
    transaction = Transaction(
        job_id=job.id,
        from_user_id=job.consumer_user_id,
        to_user_id=provider.user_id,
        amount_credits=provider_earnings,
        platform_fee_credits=platform_fee,
    )
    db.add(transaction)
    await db.flush()
