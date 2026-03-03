import logging
import traceback
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from control_plane.database import init_db
from control_plane.config import SCHEDULER_INTERVAL_SECONDS
from control_plane.auth.router import router as auth_router
from control_plane.providers.router import router as providers_router
from control_plane.jobs.router import router as jobs_router

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("peercloud")

scheduler = AsyncIOScheduler()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Initialising database...")
    await init_db()
    logger.info("Database ready.")

    # Start scheduler
    from control_plane.scheduler.worker import run_scheduler
    scheduler.add_job(
        run_scheduler,
        "interval",
        seconds=SCHEDULER_INTERVAL_SECONDS,
        id="job_scheduler",
        replace_existing=True,
    )
    scheduler.start()
    logger.info(f"Scheduler started (interval={SCHEDULER_INTERVAL_SECONDS}s)")

    yield

    # Shutdown
    scheduler.shutdown(wait=False)
    logger.info("Scheduler stopped.")


app = FastAPI(
    title="PeerCloud Control Plane",
    description="Community-Owned Cloud Compute Platform",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS – allow frontend to connect
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# API Routers
app.include_router(auth_router)
app.include_router(providers_router)
app.include_router(jobs_router)

# Serve frontend static files
import os
frontend_path = os.path.join(os.path.dirname(__file__), "..", "frontend")
if os.path.exists(frontend_path):
    app.mount("/app", StaticFiles(directory=frontend_path, html=True), name="frontend")


@app.get("/")
async def root():
    return {
        "service": "PeerCloud Control Plane",
        "version": "1.0.0",
        "docs": "/docs",
        "frontend": "/app",
    }


@app.get("/health")
async def health():
    return {"status": "ok"}
