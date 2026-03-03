from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, EmailStr, Field


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------
class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    email: EmailStr
    password: str = Field(..., min_length=6)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: str
    role: str
    name: str


class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    role: str
    created_at: datetime
    wallet_balance: Optional[float] = None

    class Config:
        from_attributes = True


# ---------------------------------------------------------------------------
# Provider
# ---------------------------------------------------------------------------
class ProviderRegisterRequest(BaseModel):
    cpu_cores: int = Field(..., ge=1, le=128)
    ram_mb: int = Field(..., ge=256)
    gpu_name: Optional[str] = None
    price_cpu_per_min: float = Field(default=0.5, ge=0)
    price_ram_mb_per_min: float = Field(default=0.001, ge=0)
    price_gpu_per_min: Optional[float] = Field(default=None, ge=0)


class ProviderResponse(BaseModel):
    id: str
    user_id: str
    cpu_cores: int
    ram_mb: int
    gpu_name: Optional[str]
    price_cpu_per_min: float
    price_ram_mb_per_min: float
    price_gpu_per_min: Optional[float]
    status: str
    last_heartbeat_at: Optional[datetime]

    class Config:
        from_attributes = True


class HeartbeatResponse(BaseModel):
    status: str
    last_heartbeat_at: datetime


# ---------------------------------------------------------------------------
# Jobs
# ---------------------------------------------------------------------------
class JobCreateRequest(BaseModel):
    req_cpu_cores: int = Field(default=1, ge=1)
    req_ram_mb: int = Field(default=512, ge=256)
    needs_gpu: bool = Field(default=False)
    max_runtime_min: int = Field(default=10, ge=1, le=60)


class JobResponse(BaseModel):
    id: str
    consumer_user_id: str
    provider_id: Optional[str]
    status: str
    req_cpu_cores: int
    req_ram_mb: int
    needs_gpu: bool
    max_runtime_min: int
    created_at: datetime
    started_at: Optional[datetime]
    finished_at: Optional[datetime]
    fail_reason: Optional[str]

    class Config:
        from_attributes = True


class JobDetailResponse(JobResponse):
    metrics: Optional["JobMetricsResponse"] = None


class JobMetricsResponse(BaseModel):
    runtime_seconds: float
    billed_cpu_core_minutes: float
    billed_ram_mb_minutes: float
    billed_gpu_minutes: float
    total_cost_credits: float

    class Config:
        from_attributes = True


class JobStartRequest(BaseModel):
    provider_id: str


class JobCompleteRequest(BaseModel):
    provider_id: str


class JobFailRequest(BaseModel):
    provider_id: str
    reason: str


# ---------------------------------------------------------------------------
# Wallet
# ---------------------------------------------------------------------------
class WalletResponse(BaseModel):
    user_id: str
    balance_credits: float
    updated_at: Optional[datetime]

    class Config:
        from_attributes = True


class TransactionResponse(BaseModel):
    id: str
    job_id: str
    from_user_id: Optional[str]
    to_user_id: Optional[str]
    amount_credits: float
    platform_fee_credits: float
    created_at: datetime

    class Config:
        from_attributes = True


JobDetailResponse.model_rebuild()
