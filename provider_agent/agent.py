"""
PeerCloud Provider Agent
========================
Polls the control plane for assigned jobs and executes them in Docker containers.

Usage:
    python -m provider_agent.agent

Environment Variables:
    AGENT_EMAIL     - Provider account email
    AGENT_PASSWORD  - Provider account password
    CONTROL_PLANE_URL - e.g. http://localhost:8000
    POLL_INTERVAL_SECONDS - default 5
    WORKSPACE_BASE  - temp workspace directory
"""

import time
import logging
import httpx
import os
import sys

from provider_agent.config import (
    CONTROL_PLANE_URL,
    AGENT_EMAIL,
    AGENT_PASSWORD,
    POLL_INTERVAL_SECONDS,
    WORKSPACE_BASE,
)
from provider_agent.executor import execute_job, cleanup_workspace

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [AGENT] %(levelname)s %(message)s",
)
logger = logging.getLogger("agent")


class PeerCloudAgent:
    def __init__(self):
        self.token: str | None = None
        self.provider_id: str | None = None
        self.client = httpx.Client(base_url=CONTROL_PLANE_URL, timeout=30)

    def login(self):
        if not AGENT_EMAIL or not AGENT_PASSWORD:
            logger.error("AGENT_EMAIL and AGENT_PASSWORD must be set in .env")
            sys.exit(1)

        resp = self.client.post("/auth/login", json={
            "email": AGENT_EMAIL,
            "password": AGENT_PASSWORD,
        })
        resp.raise_for_status()
        data = resp.json()
        self.token = data["access_token"]
        self.client.headers.update({"Authorization": f"Bearer {self.token}"})
        logger.info(f"Logged in as {AGENT_EMAIL}")

    def send_heartbeat(self):
        try:
            resp = self.client.post("/providers/heartbeat")
            if resp.status_code == 200:
                data = resp.json()
                logger.debug(f"Heartbeat sent – status={data['status']}")
            elif resp.status_code == 404:
                logger.warning("Provider not registered. Please register via the frontend or API first.")
        except Exception as e:
            logger.warning(f"Heartbeat failed: {e}")

    def get_provider_id(self) -> str | None:
        try:
            resp = self.client.get("/providers/me")
            if resp.status_code == 200:
                return resp.json()["id"]
        except Exception:
            pass
        return None

    def poll_for_job(self) -> dict | None:
        try:
            resp = self.client.get("/providers/assigned-job")
            if resp.status_code == 200:
                return resp.json().get("job")
        except Exception as e:
            logger.warning(f"Poll failed: {e}")
        return None

    def download_input_zip(self, job_id: str, remote_path: str) -> str:
        """Download the job input ZIP from the control plane storage."""
        # The control plane exposes the file via the job record path.
        # For local deployment, we can directly reference the path.
        # If remote, fetch via a dedicated endpoint.
        local_path = os.path.join(WORKSPACE_BASE, f"{job_id}_input.zip")
        if os.path.exists(remote_path):
            # Same machine – just use the path directly
            return remote_path
        # Remote – download via API (future enhancement)
        raise RuntimeError(f"Cannot access input file at: {remote_path}")

    def execute(self, job: dict):
        job_id = job["id"]
        logger.info(f"Starting execution for job {job_id}")

        # Mark RUNNING
        pid = self.provider_id or self.get_provider_id()
        self.provider_id = pid
        try:
            resp = self.client.post(f"/jobs/{job_id}/start", json={"provider_id": pid})
            if resp.status_code != 200:
                logger.error(f"Failed to mark job running: {resp.text}")
                return
        except Exception as e:
            logger.error(f"Start request failed: {e}")
            return

        # Local input path
        input_zip_path = job.get("input_zip_path", "")

        try:
            output_zip, logs_path = execute_job(
                job_id=job_id,
                input_zip_path=input_zip_path,
                req_cpu_cores=job["req_cpu_cores"],
                req_ram_mb=job["req_ram_mb"],
                max_runtime_min=job["max_runtime_min"],
                workspace_base=WORKSPACE_BASE,
            )

            # Upload output + logs to mark COMPLETED
            with open(output_zip, "rb") as oz, open(logs_path, "rb") as lf:
                resp = self.client.post(
                    f"/jobs/{job_id}/complete",
                    data={"provider_id": pid},
                    files={
                        "output_zip": ("output.zip", oz, "application/zip"),
                        "logs_file": ("logs.txt", lf, "text/plain"),
                    },
                )
            if resp.status_code == 200:
                logger.info(f"Job {job_id} COMPLETED and billing settled.")
            else:
                logger.error(f"Complete endpoint error: {resp.text}")

        except Exception as e:
            error_msg = str(e)
            logger.error(f"Job {job_id} FAILED: {error_msg}")
            try:
                # Try to upload whatever logs exist
                logs_path_attempt = os.path.join(WORKSPACE_BASE, job_id, "logs.txt")
                if os.path.exists(logs_path_attempt):
                    with open(logs_path_attempt, "rb") as lf:
                        self.client.post(f"/jobs/{job_id}/complete",
                            data={"provider_id": pid},
                            files={
                                "output_zip": ("output.zip", b"", "application/zip"),
                                "logs_file": ("logs.txt", lf, "text/plain"),
                            }
                        )
            except Exception:
                pass
            self.client.post(f"/jobs/{job_id}/fail", json={
                "provider_id": pid,
                "reason": error_msg,
            })
        finally:
            cleanup_workspace(job_id, WORKSPACE_BASE)

    def run(self):
        logger.info("PeerCloud Provider Agent starting...")
        self.login()

        heartbeat_counter = 0
        while True:
            # Send heartbeat every iteration
            self.send_heartbeat()

            # Poll for assigned job
            job = self.poll_for_job()
            if job:
                self.execute(job)
            else:
                logger.debug("No assigned job. Waiting...")

            time.sleep(POLL_INTERVAL_SECONDS)


if __name__ == "__main__":
    agent = PeerCloudAgent()
    agent.run()
