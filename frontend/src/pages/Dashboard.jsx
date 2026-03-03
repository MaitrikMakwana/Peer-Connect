import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '../context/AuthContext'
import Navbar from '../components/Navbar'
import JobModal from '../components/JobModal'
import api from '../api'

const STATUS_ICON = { queued: '⏳', assigned: '🔵', running: '⚡', completed: '✅', failed: '❌' }

function formatDate(d) {
    if (!d) return '—'
    return new Date(d).toLocaleString()
}

async function downloadFile(jobId, type) {
    const token = localStorage.getItem('pc_token')
    const res = await fetch(`http://localhost:8000/jobs/${jobId}/${type}`, {
        headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) { alert(`Failed to download ${type}: ${res.status} ${res.statusText}`); return }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = type === 'logs' ? `job_${jobId.slice(0, 8)}_logs.txt` : `job_${jobId.slice(0, 8)}_output.zip`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
}

// ─── Submit Job Tab ───────────────────────────────────────────────
function SubmitTab({ onJobSubmitted }) {
    const [cpu, setCpu] = useState(1)
    const [ram, setRam] = useState(512)
    const [runtime, setRuntime] = useState(10)
    const [gpu, setGpu] = useState(false)
    const [file, setFile] = useState(null)
    const [dragging, setDragging] = useState(false)
    const [loading, setLoading] = useState(false)
    const [msg, setMsg] = useState(null)

    const handleDrop = e => {
        e.preventDefault(); setDragging(false)
        const f = e.dataTransfer.files[0]
        if (f?.name.endsWith('.zip')) setFile(f)
    }

    const handleSubmit = async e => {
        e.preventDefault()
        if (!file) { setMsg({ type: 'error', text: 'Please select a ZIP file.' }); return }
        setLoading(true); setMsg(null)
        const fd = new FormData()
        fd.append('job_zip', file)
        fd.append('req_cpu_cores', cpu)
        fd.append('req_ram_mb', ram)
        fd.append('max_runtime_min', runtime)
        fd.append('needs_gpu', gpu)
        try {
            const res = await api.post('/jobs', fd)
            setMsg({ type: 'success', text: `✅ Job submitted! ID: ${res.data.id.slice(0, 8)}… Status: QUEUED` })
            setFile(null)
            onJobSubmitted?.()
        } catch (err) {
            setMsg({ type: 'error', text: err.response?.data?.detail || 'Submission failed' })
        } finally {
            setLoading(false)
        }
    }

    return (
        <div>
            <div className="section-header">
                <div>
                    <h2>Submit Compute Job</h2>
                    <p className="section-sub">Upload a ZIP containing your <code>run.sh</code> script</p>
                </div>
            </div>

            <div className="card">
                <form onSubmit={handleSubmit}>
                    <div className="form-row">
                        <div className="form-group">
                            <label>CPU Cores</label>
                            <input type="number" min={1} max={32} value={cpu} onChange={e => setCpu(+e.target.value)} required />
                        </div>
                        <div className="form-group">
                            <label>RAM (MB)</label>
                            <input type="number" min={256} max={32768} step={256} value={ram} onChange={e => setRam(+e.target.value)} required />
                        </div>
                    </div>
                    <div className="form-row">
                        <div className="form-group">
                            <label>Max Runtime (minutes)</label>
                            <input type="number" min={1} max={60} value={runtime} onChange={e => setRuntime(+e.target.value)} required />
                        </div>
                        <div className="form-group">
                            <label>GPU Required</label>
                            <div className="toggle-wrap">
                                <label className="toggle-switch">
                                    <input type="checkbox" checked={gpu} onChange={e => setGpu(e.target.checked)} />
                                    <span className="toggle-slider" />
                                </label>
                                <span className="toggle-label">{gpu ? 'GPU Required' : 'No GPU'}</span>
                            </div>
                        </div>
                    </div>

                    <div className="form-group">
                        <label>Job Package (ZIP)</label>
                        <div
                            className={`drop-zone ${dragging ? 'drag-over' : ''}`}
                            onClick={() => document.getElementById('job-zip-input').click()}
                            onDragOver={e => { e.preventDefault(); setDragging(true) }}
                            onDragLeave={() => setDragging(false)}
                            onDrop={handleDrop}
                        >
                            <div className="drop-icon">📦</div>
                            {file
                                ? <div className="drop-filename">📦 {file.name} ({(file.size / 1024).toFixed(1)} KB)</div>
                                : <>
                                    <div className="drop-text">Drop your <strong>job.zip</strong> here or click to browse</div>
                                    <div className="drop-hint">Must contain <code>run.sh</code> at root. Outputs → <code>/workspace/output/</code></div>
                                </>
                            }
                            <input id="job-zip-input" type="file" accept=".zip" style={{ display: 'none' }} onChange={e => setFile(e.target.files[0])} />
                        </div>
                    </div>

                    {msg && <div className={`status-msg ${msg.type}`}>{msg.text}</div>}
                    <button type="submit" className="btn btn-primary" disabled={loading}>
                        {loading ? 'Submitting…' : '🚀 Submit Job'}
                    </button>
                </form>
            </div>

            <div className="card">
                <h3>📖 Job Package Format</h3>
                <div className="code-block">
                    <pre>{`job.zip\n├── run.sh          ← Entry point (required)\n├── input/          ← Your input data (optional)\n└── ...             ← Any dependencies`}</pre>
                </div>
                <h4>Example run.sh</h4>
                <div className="code-block">
                    <pre>{`#!/bin/bash\napt-get install -y python3 -q\necho "Hello from PeerCloud!" > /workspace/output/hello.txt\npython3 -c "print('Done!')" `}</pre>
                </div>
                <p className="info-note">Write outputs to <code>/workspace/output/</code> — these will be zipped and returned.</p>
            </div>
        </div>
    )
}

// ─── My Jobs Tab ─────────────────────────────────────────────────
function JobsTab() {
    const [jobs, setJobs] = useState([])
    const [loading, setLoading] = useState(true)
    const [selectedJob, setSelectedJob] = useState(null)

    const load = useCallback(async () => {
        try {
            const res = await api.get('/jobs')
            setJobs(res.data)
        } catch {
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        load()
        const t = setInterval(load, 10000)
        return () => clearInterval(t)
    }, [load])

    if (loading) return <div className="loading-state"><div className="spinner" /></div>

    return (
        <div>
            <div className="section-header">
                <h2>My Jobs</h2>
                <button className="btn btn-ghost btn-sm" onClick={load}>↻ Refresh</button>
            </div>

            {jobs.length === 0
                ? <div className="empty-state"><div className="empty-icon">🚀</div><p>No jobs submitted yet</p></div>
                : <div className="jobs-list">
                    {jobs.map(j => (
                        <div key={j.id} className="job-card" onClick={() => setSelectedJob(j.id)}>
                            <div className="job-card-header">
                                <span className="job-id">#{j.id.slice(0, 8)}…</span>
                                <span className={`status-badge status-${j.status}`}>{STATUS_ICON[j.status]} {j.status.toUpperCase()}</span>
                            </div>
                            <div className="job-card-meta">
                                <span>🖥️ {j.req_cpu_cores} CPU</span>
                                <span>💾 {j.req_ram_mb}MB RAM</span>
                                {j.needs_gpu && <span>🎮 GPU</span>}
                                <span>⏱️ {j.max_runtime_min}min max</span>
                            </div>
                            <div className="job-card-footer">
                                <span className="job-time">{formatDate(j.created_at)}</span>
                                {j.status === 'completed' && (
                                    <div className="job-actions" onClick={e => e.stopPropagation()}>
                                        <button onClick={() => downloadFile(j.id, 'logs')} className="btn btn-ghost btn-xs">📄 Logs</button>
                                        <button onClick={() => downloadFile(j.id, 'output')} className="btn btn-ghost btn-xs">📥 Output</button>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            }
            {selectedJob && <JobModal jobId={selectedJob} onClose={() => setSelectedJob(null)} />}
        </div>
    )
}

// ─── My Node Tab ──────────────────────────────────────────────────
function NodeTab() {
    const [node, setNode] = useState(null)
    const [notRegistered, setNotRegistered] = useState(false)
    const [loading, setLoading] = useState(true)
    const [regLoading, setRegLoading] = useState(false)
    const [regMsg, setRegMsg] = useState(null)
    const [hbRunning, setHbRunning] = useState(false)
    const [hbStatus, setHbStatus] = useState(null)
    const hbRef = useRef(null)

    const [cpu, setCpu] = useState(2)
    const [ram, setRam] = useState(2048)
    const [gpuName, setGpuName] = useState('')
    const [cpuPrice, setCpuPrice] = useState(0.5)
    const [ramPrice, setRamPrice] = useState(0.001)
    const [gpuPrice, setGpuPrice] = useState('')

    const fetchNode = useCallback(async () => {
        try {
            const r = await api.get('/providers/me')
            setNode(r.data)
            setNotRegistered(false)
        } catch {
            setNotRegistered(true)
            setNode(null)
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetchNode() }, [fetchNode])

    const registerNode = async e => {
        e.preventDefault()
        setRegLoading(true); setRegMsg(null)
        try {
            await api.post('/providers/register', {
                cpu_cores: cpu, ram_mb: ram, gpu_name: gpuName || null,
                price_cpu_per_min: cpuPrice, price_ram_mb_per_min: ramPrice,
                price_gpu_per_min: gpuPrice ? +gpuPrice : null,
            })
            setRegMsg({ type: 'success', text: '✅ Node registered! Start heartbeats to go online.' })
            fetchNode()
        } catch (err) {
            setRegMsg({ type: 'error', text: err.response?.data?.detail || 'Registration failed' })
        } finally {
            setRegLoading(false)
        }
    }

    const sendHeartbeat = async () => {
        try {
            const r = await api.post('/providers/heartbeat', {})
            setHbStatus(r.data)
            fetchNode()
        } catch { }
    }

    const startHb = () => {
        setHbRunning(true)
        sendHeartbeat()
        hbRef.current = setInterval(sendHeartbeat, 15000)
    }

    const stopHb = () => {
        setHbRunning(false)
        clearInterval(hbRef.current)
        setHbStatus(null)
    }

    useEffect(() => () => clearInterval(hbRef.current), [])

    if (loading) return <div className="loading-state"><div className="spinner" /></div>

    return (
        <div>
            <div className="section-header">
                <div>
                    <h2>My Compute Node</h2>
                    <p className="section-sub">Share your machine's resources and earn credits</p>
                </div>
            </div>

            {node && (
                <div className="card">
                    <h3>Node Status</h3>
                    <div className="node-spec-grid">
                        <div className="node-spec"><div className="spec-val">{node.cpu_cores}</div><div className="spec-label">CPU Cores</div></div>
                        <div className="node-spec"><div className="spec-val">{(node.ram_mb / 1024).toFixed(1)}GB</div><div className="spec-label">RAM</div></div>
                        <div className="node-spec"><div className="spec-val">{node.gpu_name || 'None'}</div><div className="spec-label">GPU</div></div>
                        <div className="node-spec"><div className="spec-val"><span className={`status-badge status-${node.status}`}>{node.status.toUpperCase()}</span></div><div className="spec-label">Status</div></div>
                    </div>
                    <div className="node-pricing">
                        <span>💵 {node.price_cpu_per_min} Cr/CPU·min</span>
                        <span>💵 {node.price_ram_mb_per_min} Cr/MB·min</span>
                        {node.gpu_name && <span>💵 {node.price_gpu_per_min} Cr/GPU·min</span>}
                    </div>
                </div>
            )}

            {node && (
                <div className="card">
                    <h3>⚡ Node Heartbeat</h3>
                    <p className="info-note">Keep heartbeats running to stay ONLINE and receive jobs. Timeout: 30s without heartbeat = OFFLINE.</p>
                    <div className="heartbeat-status">
                        <div className={`heartbeat-indicator ${hbRunning ? 'pulse' : ''} ${hbStatus ? (hbStatus.status === 'online' ? 'hb-online' : hbStatus.status === 'busy' ? 'hb-busy' : 'hb-offline') : 'hb-offline'}`}>●</div>
                        <span style={{ color: 'var(--text-secondary)' }}>
                            {hbStatus ? `Node is ${hbStatus.status.toUpperCase()}` : hbRunning ? 'Starting…' : 'Heartbeats stopped'}
                        </span>
                    </div>
                    <div className="heartbeat-controls">
                        {!hbRunning
                            ? <button className="btn btn-primary" onClick={startHb}>▶ Start Heartbeats</button>
                            : <button className="btn btn-danger" onClick={stopHb}>⏹ Stop</button>
                        }
                    </div>
                    {hbStatus && <p className="info-note">Last heartbeat: {formatDate(hbStatus.last_heartbeat_at)}</p>}
                </div>
            )}

            {notRegistered && (
                <div className="card">
                    <h3>Register Compute Node</h3>
                    <p className="info-note">Register your machine to start earning credits when jobs are assigned to you.</p>
                    <form onSubmit={registerNode}>
                        <div className="form-row">
                            <div className="form-group">
                                <label>CPU Cores Available</label>
                                <input type="number" min={1} max={128} value={cpu} onChange={e => setCpu(+e.target.value)} required />
                            </div>
                            <div className="form-group">
                                <label>RAM Available (MB)</label>
                                <input type="number" min={256} step={256} value={ram} onChange={e => setRam(+e.target.value)} required />
                            </div>
                        </div>
                        <div className="form-group">
                            <label>GPU Name (leave empty if none)</label>
                            <input type="text" placeholder="e.g. NVIDIA RTX 3080" value={gpuName} onChange={e => setGpuName(e.target.value)} />
                        </div>
                        <div className="form-row">
                            <div className="form-group">
                                <label>Price per CPU·min (Cr)</label>
                                <input type="number" min={0} step={0.01} value={cpuPrice} onChange={e => setCpuPrice(+e.target.value)} required />
                            </div>
                            <div className="form-group">
                                <label>Price per MB·min (Cr)</label>
                                <input type="number" min={0} step={0.0001} value={ramPrice} onChange={e => setRamPrice(+e.target.value)} required />
                            </div>
                        </div>
                        <div className="form-group">
                            <label>Price per GPU·min (Cr, optional)</label>
                            <input type="number" min={0} step={0.1} value={gpuPrice} onChange={e => setGpuPrice(e.target.value)} placeholder="Leave empty if no GPU" />
                        </div>
                        {regMsg && <div className={`status-msg ${regMsg.type}`}>{regMsg.text}</div>}
                        <button type="submit" className="btn btn-primary" disabled={regLoading}>
                            {regLoading ? 'Registering…' : '🖥️ Register Node'}
                        </button>
                    </form>
                </div>
            )}
        </div>
    )
}

// ─── Activity Tab (jobs handled by this node) ─────────────────────
function ActivityTab() {
    const [jobs, setJobs] = useState([])
    const [loading, setLoading] = useState(true)

    const load = useCallback(async () => {
        try {
            const [allJobs, myNode] = await Promise.all([
                api.get('/jobs/all').then(r => r.data),
                api.get('/providers/me').then(r => r.data).catch(() => null),
            ])
            const filtered = myNode ? allJobs.filter(j => j.provider_id === myNode.id) : []
            setJobs(filtered)
        } catch { } finally { setLoading(false) }
    }, [])

    useEffect(() => {
        load()
        const t = setInterval(load, 8000)
        return () => clearInterval(t)
    }, [load])

    return (
        <div>
            <div className="section-header">
                <h2>Node Activity</h2>
                <button className="btn btn-ghost btn-sm" onClick={load}>↻ Refresh</button>
            </div>
            {loading ? <div className="loading-state"><div className="spinner" /></div>
                : jobs.length === 0
                    ? <div className="empty-state"><div className="empty-icon">⏳</div><p>No jobs assigned to your node yet</p></div>
                    : <div className="jobs-list">
                        {jobs.map(j => (
                            <div key={j.id} className="job-card" style={{ cursor: 'default' }}>
                                <div className="job-card-header">
                                    <span className="job-id">#{j.id.slice(0, 8)}…</span>
                                    <span className={`status-badge status-${j.status}`}>{STATUS_ICON[j.status]} {j.status.toUpperCase()}</span>
                                </div>
                                <div className="job-card-meta">
                                    <span>🖥️ {j.req_cpu_cores} CPU</span>
                                    <span>💾 {j.req_ram_mb}MB RAM</span>
                                    <span>⏱️ {j.max_runtime_min}min max</span>
                                </div>
                                <div className="job-card-footer">
                                    <span className="job-time">{formatDate(j.created_at)}</span>
                                </div>
                            </div>
                        ))}
                    </div>
            }
        </div>
    )
}

// ─── Wallet Tab ───────────────────────────────────────────────────
function WalletTab({ credits }) {
    const [jobs, setJobs] = useState([])

    useEffect(() => {
        api.get('/jobs').then(r => setJobs(r.data.filter(j => j.status === 'completed'))).catch(() => { })
    }, [])

    return (
        <div>
            <div className="section-header"><h2>Wallet</h2></div>
            <div className="wallet-hero">
                <div className="wallet-label">Available Credits</div>
                <div className="wallet-amount">{credits !== null ? Number(credits).toFixed(4) : '—'} Cr</div>
                <div className="wallet-sub">Earned from providing compute + remaining from purchases</div>
            </div>
            <div className="card">
                <h3>Completed Jobs (as Consumer)</h3>
                {jobs.length === 0
                    ? <p className="info-note">No completed jobs yet.</p>
                    : jobs.map(j => (
                        <div key={j.id} className="tx-row">
                            <span className="tx-id">#{j.id.slice(0, 8)}…</span>
                            <span className="tx-status">COMPLETED</span>
                            <span className="tx-time">{formatDate(j.finished_at)}</span>
                        </div>
                    ))
                }
            </div>
        </div>
    )
}

// ─── Unified Dashboard ────────────────────────────────────────────
export default function Dashboard() {
    const [activeTab, setActiveTab] = useState('submit')
    const [credits, setCredits] = useState(null)
    const { user } = useAuth()

    const fetchCredits = useCallback(async () => {
        try {
            const r = await api.get('/auth/wallet')
            setCredits(r.data.balance_credits)
        } catch { }
    }, [])

    useEffect(() => {
        fetchCredits()
        const t = setInterval(fetchCredits, 15000)
        return () => clearInterval(t)
    }, [fetchCredits])

    const tabs = [
        { id: 'submit', icon: '🚀', label: 'Submit Job', group: 'Consumer' },
        { id: 'jobs', icon: '📋', label: 'My Jobs', group: 'Consumer' },
        { id: 'node', icon: '🖥️', label: 'My Node', group: 'Provider' },
        { id: 'activity', icon: '📊', label: 'Node Activity', group: 'Provider' },
        { id: 'wallet', icon: '💰', label: 'Wallet', group: null },
    ]

    return (
        <>
            <Navbar credits={credits} />
            <div className="page-layout">
                <aside className="sidebar">
                    <nav className="sidebar-nav">
                        <div className="sidebar-section-label">🛒 Consumer</div>
                        {tabs.filter(t => t.group === 'Consumer').map(t => (
                            <button key={t.id} className={`sidebar-link ${activeTab === t.id ? 'active' : ''}`} onClick={() => setActiveTab(t.id)}>
                                <span className="sidebar-icon">{t.icon}</span> {t.label}
                            </button>
                        ))}
                        <div className="sidebar-section-label">⚡ Provider</div>
                        {tabs.filter(t => t.group === 'Provider').map(t => (
                            <button key={t.id} className={`sidebar-link ${activeTab === t.id ? 'active' : ''}`} onClick={() => setActiveTab(t.id)}>
                                <span className="sidebar-icon">{t.icon}</span> {t.label}
                            </button>
                        ))}
                        <div className="sidebar-section-label">⚙️ Account</div>
                        {tabs.filter(t => t.group === null).map(t => (
                            <button key={t.id} className={`sidebar-link ${activeTab === t.id ? 'active' : ''}`} onClick={() => setActiveTab(t.id)}>
                                <span className="sidebar-icon">{t.icon}</span> {t.label}
                            </button>
                        ))}
                    </nav>
                </aside>
                <main className="main-content">
                    {activeTab === 'submit' && <SubmitTab onJobSubmitted={fetchCredits} />}
                    {activeTab === 'jobs' && <JobsTab />}
                    {activeTab === 'node' && <NodeTab />}
                    {activeTab === 'activity' && <ActivityTab />}
                    {activeTab === 'wallet' && <WalletTab credits={credits} />}
                </main>
            </div>
        </>
    )
}
