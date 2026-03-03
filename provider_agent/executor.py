import os
import zipfile
import shutil
import subprocess
import logging
from pathlib import Path

logger = logging.getLogger("executor")


def execute_job(
    job_id: str,
    input_zip_path: str,
    req_cpu_cores: int,
    req_ram_mb: int,
    max_runtime_min: int,
    workspace_base: str,
) -> tuple[str, str]:
    """
    Execute a job inside a Docker container.
    Returns (output_zip_path, logs_path).
    Raises RuntimeError on failure.
    """
    workspace = os.path.join(workspace_base, job_id)
    os.makedirs(workspace, exist_ok=True)
    output_dir = os.path.join(workspace, "output")
    os.makedirs(output_dir, exist_ok=True)

    # Extract input zip
    logger.info(f"Extracting {input_zip_path} -> {workspace}")
    with zipfile.ZipFile(input_zip_path, "r") as zf:
        zf.extractall(workspace)

    # Verify run.sh exists
    run_sh = os.path.join(workspace, "run.sh")
    if not os.path.exists(run_sh):
        raise RuntimeError("Job package missing run.sh")

    # Build docker command
    # Docker Desktop on Windows accepts native Windows paths directly (e.g. C:/path/to/workspace)
    abs_workspace = os.path.abspath(workspace).replace("\\", "/")
    timeout_sec = max_runtime_min * 60

    cmd = [
        "docker", "run",
        "--rm",
        "--name", f"peercloud-job-{job_id[:8]}",
        f"--cpus={req_cpu_cores}",
        f"--memory={req_ram_mb}m",
        "--security-opt=no-new-privileges",
        "-v", f"{abs_workspace}:/workspace",
        "-w", "/workspace",
        "ubuntu:22.04",
        "bash", "run.sh",
    ]

    logger.info(f"Running: {' '.join(cmd)}")

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout_sec,
        )
        logs_content = f"=== STDOUT ===\n{result.stdout}\n\n=== STDERR ===\n{result.stderr}\n\nExit code: {result.returncode}"
        job_failed = result.returncode != 0
    except subprocess.TimeoutExpired:
        logs_content = f"Job timed out after {max_runtime_min} minutes."
        job_failed = True
        # Try to stop the container
        subprocess.run(["docker", "stop", f"peercloud-job-{job_id[:8]}"], capture_output=True)

    # Save logs
    logs_path = os.path.join(workspace, "logs.txt")
    with open(logs_path, "w") as f:
        f.write(logs_content)

    if job_failed:
        raise RuntimeError(f"Job container exited with error. Check logs.")

    # Zip output directory
    output_zip_path = os.path.join(workspace, "output.zip")
    with zipfile.ZipFile(output_zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for root, _, files in os.walk(output_dir):
            for file in files:
                file_path = os.path.join(root, file)
                arcname = os.path.relpath(file_path, output_dir)
                zf.write(file_path, arcname)

    # If output dir was empty, still provide a zip with a note
    if not any(os.scandir(output_dir)):
        with zipfile.ZipFile(output_zip_path, "w") as zf:
            zf.writestr("README.txt", "No files were written to /workspace/output/")

    return output_zip_path, logs_path


def cleanup_workspace(job_id: str, workspace_base: str):
    workspace = os.path.join(workspace_base, job_id)
    if os.path.exists(workspace):
        shutil.rmtree(workspace, ignore_errors=True)
