@echo off
echo ============================================
echo  PeerCloud Startup Script
echo ============================================

echo.
echo [1/4] Starting PostgreSQL via Docker...
docker-compose up -d db
if errorlevel 1 (
    echo ERROR: Docker is not running. Please start Docker Desktop first and re-run this script.
    pause
    exit /b 1
)

echo Waiting for PostgreSQL to be ready...
timeout /t 6 /nobreak > NUL

echo.
echo [2/4] Starting Control Plane (FastAPI backend)...
start "PeerCloud Control Plane" cmd /k "cd /d e:\peerconnect && python -m uvicorn control_plane.main:app --reload --port 8000"

timeout /t 4 /nobreak > NUL

echo.
echo [3/4] Starting Provider Agent...
if not exist "C:\tmp\peercloud_workspace" mkdir "C:\tmp\peercloud_workspace"
start "PeerCloud Provider Agent" cmd /k "cd /d e:\peerconnect && python -m provider_agent.agent"

timeout /t 2 /nobreak > NUL

echo.
echo [4/4] Starting React Frontend...
start "PeerCloud Frontend" cmd /k "cd /d e:\peerconnect\frontend && npm run dev"

echo.
echo ============================================
echo  PeerCloud is starting up!
echo  Control Plane API : http://localhost:8000
echo  API Docs (Swagger): http://localhost:8000/docs
echo  React Frontend    : http://localhost:5173
echo  Provider Agent    : Running in separate window
echo ============================================
echo.
pause
