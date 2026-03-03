# PeerCloud – Phase 1 Academic MVP

> **Note:** This project is currently in the **development phase** and acts as an Academic MVP. Different approaches to architecture, management, and implementation can be handled and integrated as requirements evolve.

A community-owned Infrastructure-as-a-Service (IaaS) platform that enables secure, metered compute sharing using Docker containers.

## Project Structure

```
peerconnect/
├── control_plane/          # FastAPI backend (Control Plane)
│   ├── main.py             # App entrypoint + APScheduler
│   ├── models.py           # SQLAlchemy ORM models
│   ├── schemas.py          # Pydantic schemas
│   ├── auth/               # JWT auth + user management
│   ├── providers/          # Provider node management
│   ├── jobs/               # Job submission + lifecycle
│   ├── billing/            # Cost calculation + wallet settlement
│   └── scheduler/          # Background job assignment worker
├── provider_agent/         # Provider machine polling agent
│   ├── agent.py            # Main polling loop
│   └── executor.py         # Docker execution engine
├── frontend/               # React + Vite frontend
│   └── src/
│       ├── pages/          # Auth, Dashboard, Provider
│       ├── components/     # Navbar, JobModal, ProtectedRoute
│       └── context/        # AuthContext (JWT state)
├── storage/                # Created at runtime
│   ├── inputs/             # Uploaded job ZIPs
│   ├── outputs/            # Job output ZIPs
│   └── logs/               # Execution logs
├── docker-compose.yml      # PostgreSQL service
├── requirements.txt        # Python dependencies
└── .env                    # Configuration
```

## Prerequisites

- Python 3.11+
- Node.js 18+
- Docker Desktop (must be running)

## Quick Start

### 1. Start PostgreSQL
```bash
docker-compose up -d db
```

### 2. Install Python dependencies
```bash
pip install -r requirements.txt
```

### 3. Start the Control Plane (API server)
```bash
uvicorn control_plane.main:app --reload --port 8000
```

API Docs available at: **http://localhost:8000/docs**

### 4. Start the React Frontend
```bash
cd frontend
npm install
npm run dev
```

Frontend at: **http://localhost:5173**

### 5. Start the Provider Agent (on provider machine)

First, add credentials to `.env`:
```
AGENT_EMAIL=your-provider@email.com
AGENT_PASSWORD=yourpassword
```

Then run:
```bash
python -m provider_agent.agent
```

Or use the all-in-one Windows script:
```
start.bat
```

---

## Job Lifecycle

```
QUEUED → ASSIGNED → RUNNING → COMPLETED / FAILED
                                     ↓
                              Billing Settled
```

### Job Package Format

Upload a `.zip` file containing:
```
job.zip
├── run.sh        ← Entry point (required, runs as: bash run.sh)
├── input/        ← Any input data (optional)
└── ...           ← Other scripts/files
```

Write outputs to **`/workspace/output/`** — these are returned as `output.zip`.

### Example `run.sh`
```bash
#!/bin/bash
echo "Hello from PeerCloud!" > /workspace/output/hello.txt
```

---

## Billing Model

| Component | Formula |
|---|---|
| CPU Cost | `runtime_min × req_cpu_cores × price_cpu_per_min` |
| RAM Cost | `runtime_min × req_ram_mb × price_ram_mb_per_min` |
| GPU Cost | `runtime_min × price_gpu_per_min` (if applicable) |
| Platform Fee | 15% of total |
| Provider Earnings | Total − Platform Fee |

All new users start with **100 free credits**.

---

## API Endpoints

| Method | Path | Description |
|---|---|---|
| POST | `/auth/register` | Register user + wallet |
| POST | `/auth/login` | Login → JWT |
| GET | `/auth/me` | Current user info |
| GET | `/auth/wallet` | Wallet balance |
| POST | `/providers/register` | Register compute node |
| POST | `/providers/heartbeat` | Keep node ONLINE |
| GET | `/providers/assigned-job` | Agent polls this |
| POST | `/jobs` | Submit job (ZIP upload) |
| GET | `/jobs` | List my jobs |
| GET | `/jobs/{id}` | Job detail + metrics |
| POST | `/jobs/{id}/start` | Mark RUNNING (agent) |
| POST | `/jobs/{id}/complete` | Upload results (agent) |
| POST | `/jobs/{id}/fail` | Report failure (agent) |
| GET | `/jobs/{id}/logs` | Download logs |
| GET | `/jobs/{id}/output` | Download output ZIP |
