import os
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL: str = os.getenv("DATABASE_URL", "postgresql+asyncpg://peercloud:peercloud@localhost:5432/peercloud")
SECRET_KEY: str = os.getenv("SECRET_KEY", "peercloud-super-secret-key-change-in-production-32chars")
ALGORITHM: str = os.getenv("ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))
STORAGE_BASE_PATH: str = os.getenv("STORAGE_BASE_PATH", "./storage")
PLATFORM_FEE_PERCENT: float = float(os.getenv("PLATFORM_FEE_PERCENT", "15"))
SCHEDULER_INTERVAL_SECONDS: int = int(os.getenv("SCHEDULER_INTERVAL_SECONDS", "5"))
HEARTBEAT_TIMEOUT_SECONDS: int = int(os.getenv("HEARTBEAT_TIMEOUT_SECONDS", "30"))

# Derived storage paths
INPUTS_PATH = os.path.join(STORAGE_BASE_PATH, "inputs")
OUTPUTS_PATH = os.path.join(STORAGE_BASE_PATH, "outputs")
LOGS_PATH = os.path.join(STORAGE_BASE_PATH, "logs")

# Ensure storage directories exist
for path in [INPUTS_PATH, OUTPUTS_PATH, LOGS_PATH]:
    os.makedirs(path, exist_ok=True)
