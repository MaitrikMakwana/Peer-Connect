from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List

from control_plane.database import get_db
from control_plane.models import Provider, ProviderStatus
from control_plane.schemas import ProviderRegisterRequest, ProviderResponse, HeartbeatResponse
from control_plane.auth.utils import get_current_user

router = APIRouter(prefix="/providers", tags=["Providers"])


@router.post("/register", response_model=ProviderResponse, status_code=status.HTTP_201_CREATED)
async def register_provider(
    request: ProviderRegisterRequest,
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Check if already registered
    result = await db.execute(select(Provider).where(Provider.user_id == current_user.id))
    if result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Provider node already registered for this account")

    provider = Provider(
        user_id=current_user.id,
        cpu_cores=request.cpu_cores,
        ram_mb=request.ram_mb,
        gpu_name=request.gpu_name,
        price_cpu_per_min=request.price_cpu_per_min,
        price_ram_mb_per_min=request.price_ram_mb_per_min,
        price_gpu_per_min=request.price_gpu_per_min,
        status=ProviderStatus.offline,
    )
    db.add(provider)
    await db.commit()
    await db.refresh(provider)
    return provider


@router.post("/heartbeat", response_model=HeartbeatResponse)
async def heartbeat(
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Provider).where(Provider.user_id == current_user.id))
    provider = result.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail="No registered provider node found")

    now = datetime.utcnow()
    # Only set to ONLINE if not currently BUSY (don't interrupt running job)
    if provider.status != ProviderStatus.busy:
        provider.status = ProviderStatus.online
    provider.last_heartbeat_at = now
    await db.commit()

    return HeartbeatResponse(status=provider.status.value, last_heartbeat_at=now)


@router.get("/me", response_model=ProviderResponse)
async def get_my_provider(
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Provider).where(Provider.user_id == current_user.id))
    provider = result.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail="No registered provider node found")
    return provider


@router.get("", response_model=List[ProviderResponse])
async def list_providers(
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Provider))
    providers = result.scalars().all()
    return providers


@router.get("/assigned-job")
async def get_assigned_job(
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Called by provider agent to poll for an assigned job."""
    from control_plane.models import Job, JobStatus

    result = await db.execute(select(Provider).where(Provider.user_id == current_user.id))
    provider = result.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail="No registered provider node")

    job_result = await db.execute(
        select(Job).where(
            Job.provider_id == provider.id,
            Job.status == JobStatus.assigned
        )
    )
    job = job_result.scalar_one_or_none()
    if not job:
        return {"job": None}

    return {
        "job": {
            "id": job.id,
            "req_cpu_cores": job.req_cpu_cores,
            "req_ram_mb": job.req_ram_mb,
            "needs_gpu": job.needs_gpu,
            "max_runtime_min": job.max_runtime_min,
            "input_zip_path": job.input_zip_path,
        }
    }
