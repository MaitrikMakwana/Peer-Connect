import uuid
import enum
from datetime import datetime
from sqlalchemy import (
    Column, String, Integer, Float, Boolean, DateTime,
    ForeignKey, Enum as SAEnum, Text, func
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from control_plane.database import Base


def gen_uuid():
    return str(uuid.uuid4())


class UserRole(str, enum.Enum):
    peer = "peer"
    admin = "admin"



class ProviderStatus(str, enum.Enum):
    online = "online"
    offline = "offline"
    busy = "busy"


class JobStatus(str, enum.Enum):
    queued = "queued"
    assigned = "assigned"
    running = "running"
    completed = "completed"
    failed = "failed"


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------
class User(Base):
    __tablename__ = "users"

    id = Column(String, primary_key=True, default=gen_uuid)
    name = Column(String(255), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(SAEnum(UserRole), nullable=False, default=UserRole.peer)
    created_at = Column(DateTime, default=datetime.utcnow)

    wallet = relationship("Wallet", back_populates="user", uselist=False, cascade="all, delete-orphan")
    provider = relationship("Provider", back_populates="user", uselist=False, cascade="all, delete-orphan")
    jobs_as_consumer = relationship("Job", back_populates="consumer", foreign_keys="Job.consumer_user_id")


# ---------------------------------------------------------------------------
# Wallets
# ---------------------------------------------------------------------------
class Wallet(Base):
    __tablename__ = "wallets"

    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    balance_credits = Column(Float, default=100.0, nullable=False)  # Start with 100 free credits
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="wallet")


# ---------------------------------------------------------------------------
# Providers
# ---------------------------------------------------------------------------
class Provider(Base):
    __tablename__ = "providers"

    id = Column(String, primary_key=True, default=gen_uuid)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    cpu_cores = Column(Integer, nullable=False)
    ram_mb = Column(Integer, nullable=False)
    gpu_name = Column(String(255), nullable=True)
    price_cpu_per_min = Column(Float, nullable=False, default=0.5)
    price_ram_mb_per_min = Column(Float, nullable=False, default=0.001)
    price_gpu_per_min = Column(Float, nullable=True)
    status = Column(SAEnum(ProviderStatus), default=ProviderStatus.offline, nullable=False)
    last_heartbeat_at = Column(DateTime, nullable=True)

    user = relationship("User", back_populates="provider")
    jobs = relationship("Job", back_populates="provider", foreign_keys="Job.provider_id")


# ---------------------------------------------------------------------------
# Jobs
# ---------------------------------------------------------------------------
class Job(Base):
    __tablename__ = "jobs"

    id = Column(String, primary_key=True, default=gen_uuid)
    consumer_user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    provider_id = Column(String, ForeignKey("providers.id", ondelete="SET NULL"), nullable=True)
    status = Column(SAEnum(JobStatus), default=JobStatus.queued, nullable=False)
    req_cpu_cores = Column(Integer, nullable=False, default=1)
    req_ram_mb = Column(Integer, nullable=False, default=512)
    needs_gpu = Column(Boolean, default=False, nullable=False)
    max_runtime_min = Column(Integer, default=10, nullable=False)
    input_zip_path = Column(String(512), nullable=True)
    output_zip_path = Column(String(512), nullable=True)
    logs_path = Column(String(512), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    started_at = Column(DateTime, nullable=True)
    finished_at = Column(DateTime, nullable=True)
    fail_reason = Column(Text, nullable=True)

    consumer = relationship("User", back_populates="jobs_as_consumer", foreign_keys=[consumer_user_id])
    provider = relationship("Provider", back_populates="jobs", foreign_keys=[provider_id])
    metrics = relationship("JobMetrics", back_populates="job", uselist=False, cascade="all, delete-orphan")
    transactions = relationship("Transaction", back_populates="job", cascade="all, delete-orphan")


# ---------------------------------------------------------------------------
# Job Metrics
# ---------------------------------------------------------------------------
class JobMetrics(Base):
    __tablename__ = "job_metrics"

    job_id = Column(String, ForeignKey("jobs.id", ondelete="CASCADE"), primary_key=True)
    runtime_seconds = Column(Float, nullable=False, default=0)
    billed_cpu_core_minutes = Column(Float, nullable=False, default=0)
    billed_ram_mb_minutes = Column(Float, nullable=False, default=0)
    billed_gpu_minutes = Column(Float, nullable=False, default=0)
    total_cost_credits = Column(Float, nullable=False, default=0)

    job = relationship("Job", back_populates="metrics")


# ---------------------------------------------------------------------------
# Transactions
# ---------------------------------------------------------------------------
class Transaction(Base):
    __tablename__ = "transactions"

    id = Column(String, primary_key=True, default=gen_uuid)
    job_id = Column(String, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False)
    from_user_id = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    to_user_id = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    amount_credits = Column(Float, nullable=False)
    platform_fee_credits = Column(Float, nullable=False, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)

    job = relationship("Job", back_populates="transactions")
