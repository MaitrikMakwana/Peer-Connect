import os
from dotenv import load_dotenv

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", ".env"))

CONTROL_PLANE_URL: str = os.getenv("CONTROL_PLANE_URL", "http://localhost:8000")
AGENT_EMAIL: str = os.getenv("AGENT_EMAIL", "")
AGENT_PASSWORD: str = os.getenv("AGENT_PASSWORD", "")
POLL_INTERVAL_SECONDS: int = int(os.getenv("POLL_INTERVAL_SECONDS", "5"))
WORKSPACE_BASE: str = os.getenv("WORKSPACE_BASE", "/tmp/peercloud_workspace")

os.makedirs(WORKSPACE_BASE, exist_ok=True)
