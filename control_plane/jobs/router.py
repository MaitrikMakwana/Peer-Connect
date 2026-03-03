import os
import shutil
import zipfile
from datetime import datetime
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from control_plane.database import get_db
from control_plane.models import Job, JobStatus, Provider, ProviderStatus, Wallet, JobMetrics
from control_plane.schemas import (
    JobResponse, JobDetailResponse, JobMetricsResponse,
    JobStartRequest, JobCompleteRequest, JobFailRequest
)
from control_plane.auth.utils import get_current_user
from control_plane.config import INPUTS_PATH, OUTPUTS_PATH, LOGS_PATH
from control_plane.billing.service import calculate_and_settle_billing

router = APIRouter(prefix="/jobs", tags=["Jobs"])


@router.post("", response_model=JobResponse, status_code=status.HTTP_201_CREATED)
async def submit_job(
    req_cpu_cores: int = Form(default=1),
    req_ram_mb: int = Form(default=512),
    needs_gpu: bool = Form(default=False),
    max_runtime_min: int = Form(default=10),
    job_zip: UploadFile = File(...),
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Submit a new compute job (upload a ZIP containing run.sh)."""
    if not job_zip.filename.endswith(".zip"):
        raise HTTPException(status_code=400, detail="Job package must be a .zip file")

    # Check consumer wallet has enough credits (minimum 1 credit)
    wallet_result = await db.execute(select(Wallet).where(Wallet.user_id == current_user.id))
    wallet = wallet_result.scalar_one_or_none()
    if not wallet or wallet.balance_credits < 1.0:
        raise HTTPException(status_code=400, detail="Insufficient credits. Minimum 1 credit required.")

    # Create Job record first to get the ID
    job = Job(
        consumer_user_id=current_user.id,
        req_cpu_cores=req_cpu_cores,
        req_ram_mb=req_ram_mb,
        needs_gpu=needs_gpu,
        max_runtime_min=max_runtime_min,
        status=JobStatus.queued,
    )
    db.add(job)
    await db.flush()  # get job.id

    # Save ZIP file
    zip_filename = f"{job.id}.zip"
    zip_path = os.path.join(INPUTS_PATH, zip_filename)
    with open(zip_path, "wb") as f:
        content = await job_zip.read()
        f.write(content)

    job.input_zip_path = zip_path
    await db.commit()
    await db.refresh(job)
    return job


@router.get("", response_model=List[JobResponse])
async def list_jobs(
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Job)
        .where(Job.consumer_user_id == current_user.id)
        .order_by(Job.created_at.desc())
    )
    return result.scalars().all()


@router.get("/all", response_model=List[JobResponse])
async def list_all_jobs(
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Admin / provider view of all jobs."""
    result = await db.execute(select(Job).order_by(Job.created_at.desc()))
    return result.scalars().all()


@router.get("/{job_id}", response_model=JobDetailResponse)
async def get_job(
    job_id: str,
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Job).options(selectinload(Job.metrics)).where(Job.id == job_id)
    )
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.consumer_user_id != current_user.id and current_user.role.value != "admin":
        raise HTTPException(status_code=403, detail="Access denied")

    metrics = None
    if job.metrics:
        metrics = JobMetricsResponse(
            runtime_seconds=job.metrics.runtime_seconds,
            billed_cpu_core_minutes=job.metrics.billed_cpu_core_minutes,
            billed_ram_mb_minutes=job.metrics.billed_ram_mb_minutes,
            billed_gpu_minutes=job.metrics.billed_gpu_minutes,
            total_cost_credits=job.metrics.total_cost_credits,
        )

    return JobDetailResponse(
        id=job.id,
        consumer_user_id=job.consumer_user_id,
        provider_id=job.provider_id,
        status=job.status.value,
        req_cpu_cores=job.req_cpu_cores,
        req_ram_mb=job.req_ram_mb,
        needs_gpu=job.needs_gpu,
        max_runtime_min=job.max_runtime_min,
        created_at=job.created_at,
        started_at=job.started_at,
        finished_at=job.finished_at,
        fail_reason=job.fail_reason,
        metrics=metrics,
    )


@router.post("/{job_id}/start")
async def mark_job_running(
    job_id: str,
    request: JobStartRequest,
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Called by provider agent to mark a job as RUNNING."""
    result = await db.execute(select(Job).where(Job.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    provider_result = await db.execute(select(Provider).where(Provider.user_id == current_user.id))
    provider = provider_result.scalar_one_or_none()
    if not provider or provider.id != request.provider_id:
        raise HTTPException(status_code=403, detail="Not authorized for this job")

    if job.status != JobStatus.assigned:
        raise HTTPException(status_code=400, detail=f"Cannot start job in status: {job.status.value}")

    job.status = JobStatus.running
    job.started_at = datetime.utcnow()
    await db.commit()
    return {"message": "Job marked as RUNNING"}


@router.post("/{job_id}/complete")
async def mark_job_completed(
    job_id: str,
    provider_id: str = Form(...),
    output_zip: UploadFile = File(...),
    logs_file: UploadFile = File(...),
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Called by provider agent to upload output + logs and mark COMPLETED."""
    result = await db.execute(select(Job).where(Job.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    provider_result = await db.execute(select(Provider).where(Provider.user_id == current_user.id))
    provider = provider_result.scalar_one_or_none()
    if not provider or provider.id != provider_id:
        raise HTTPException(status_code=403, detail="Not authorized for this job")

    if job.status != JobStatus.running:
        raise HTTPException(status_code=400, detail=f"Cannot complete job in status: {job.status.value}")

    # Save output zip
    output_path = os.path.join(OUTPUTS_PATH, f"{job_id}_output.zip")
    with open(output_path, "wb") as f:
        f.write(await output_zip.read())

    # Save logs
    logs_path = os.path.join(LOGS_PATH, f"{job_id}_logs.txt")
    with open(logs_path, "wb") as f:
        f.write(await logs_file.read())

    job.output_zip_path = output_path
    job.logs_path = logs_path
    job.status = JobStatus.completed
    job.finished_at = datetime.utcnow()

    # Free up provider
    provider.status = ProviderStatus.online
    await db.flush()

    # Settle billing
    await calculate_and_settle_billing(job, db)
    await db.commit()

    return {"message": "Job COMPLETED, billing settled"}


@router.post("/{job_id}/fail")
async def mark_job_failed(
    job_id: str,
    request: JobFailRequest,
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Called by provider agent to report job failure."""
    result = await db.execute(select(Job).where(Job.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    provider_result = await db.execute(select(Provider).where(Provider.user_id == current_user.id))
    provider = provider_result.scalar_one_or_none()
    if not provider or provider.id != request.provider_id:
        raise HTTPException(status_code=403, detail="Not authorized for this job")

    job.status = JobStatus.failed
    job.finished_at = datetime.utcnow()
    job.fail_reason = request.reason

    # Free up provider
    provider.status = ProviderStatus.online
    await db.commit()

    return {"message": "Job marked as FAILED"}


@router.get("/{job_id}/logs")
async def download_logs(
    job_id: str,
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Job).where(Job.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.consumer_user_id != current_user.id and current_user.role.value != "admin":
        raise HTTPException(status_code=403, detail="Access denied")
    if not job.logs_path or not os.path.exists(job.logs_path):
        raise HTTPException(status_code=404, detail="Logs not available yet")
    return FileResponse(job.logs_path, filename=f"job_{job_id}_logs.txt", media_type="text/plain")


@router.get("/{job_id}/output")
async def download_output(
    job_id: str,
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Job).where(Job.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.consumer_user_id != current_user.id and current_user.role.value != "admin":
        raise HTTPException(status_code=403, detail="Access denied")
    if not job.output_zip_path or not os.path.exists(job.output_zip_path):
        raise HTTPException(status_code=404, detail="Output not available yet")
    return FileResponse(job.output_zip_path, filename=f"job_{job_id}_output.zip", media_type="application/zip")
