import logging
from datetime import datetime, timedelta
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from sqlalchemy.orm import selectinload

from control_plane.database import AsyncSessionLocal
from control_plane.models import Job, Provider, JobStatus, ProviderStatus
from control_plane.config import HEARTBEAT_TIMEOUT_SECONDS

logger = logging.getLogger("scheduler")


async def run_scheduler():
    """
    Background scheduling loop.
    Assigns the oldest QUEUED job to a matching ONLINE provider.
    Called every SCHEDULER_INTERVAL_SECONDS by APScheduler.
    """
    async with AsyncSessionLocal() as db:
        try:
            await _schedule_jobs(db)
        except Exception as e:
            logger.error(f"Scheduler error: {e}")


async def _schedule_jobs(db: AsyncSession):
    # Fetch oldest QUEUED job
    job_result = await db.execute(
        select(Job)
        .where(Job.status == JobStatus.queued)
        .order_by(Job.created_at.asc())
        .limit(1)
    )
    job = job_result.scalar_one_or_none()
    if not job:
        return  # Nothing to schedule

    logger.info(f"Scheduling job {job.id} (CPU={job.req_cpu_cores}, RAM={job.req_ram_mb}MB, GPU={job.needs_gpu})")

    # Find available online providers
    heartbeat_cutoff = datetime.utcnow() - timedelta(seconds=HEARTBEAT_TIMEOUT_SECONDS)

    providers_result = await db.execute(
        select(Provider).where(
            and_(
                Provider.status == ProviderStatus.online,
                Provider.last_heartbeat_at >= heartbeat_cutoff,
                Provider.cpu_cores >= job.req_cpu_cores,
                Provider.ram_mb >= job.req_ram_mb,
            )
        ).order_by(Provider.last_heartbeat_at.desc())  # prefer most recently active
    )
    providers = providers_result.scalars().all()

    # GPU filter
    if job.needs_gpu:
        providers = [p for p in providers if p.gpu_name is not None]

    if not providers:
        logger.info(f"No available provider for job {job.id}")
        return

    # Assign to first matching provider
    chosen = providers[0]
    job.status = JobStatus.assigned
    job.provider_id = chosen.id
    chosen.status = ProviderStatus.busy

    await db.commit()
    logger.info(f"Job {job.id} assigned to provider {chosen.id}")
