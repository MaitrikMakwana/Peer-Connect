import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '../context/AuthContext'
import Navbar from '../components/Navbar'
import api from '../api'

const STATUS_ICON = { queued: '⏳', assigned: '🔵', running: '⚡', completed: '✅', failed: '❌' }
function formatDate(d) { if (!d) return '—'; return new Date(d).toLocaleString() }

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

    // Form state
    const [cpu, setCpu] = useState(2)
    const [ram, setRam] = useState(2048)
    const [gpu, setGpu] = useState('')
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

    const register = async e => {
        e.preventDefault()
        setRegLoading(true); setRegMsg(null)
        try {
            await api.post('/providers/register', {
                cpu_cores: cpu, ram_mb: ram, gpu_name: gpu || null,
                price_cpu_per_min: cpuPrice, price_ram_mb_per_min: ramPrice,
                price_gpu_per_min: gpuPrice ? +gpuPrice : null,
            })
            setRegMsg({ type: 'success', text: '✅ Node registered!' })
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
                    <p className="section-sub">Register your machine to start earning credits</p>
                </div>
            </div>

            {/* Node Status */}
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

            {/* Heartbeat */}
            {node && (
                <div className="card">
                    <h3>⚡ Node Heartbeat</h3>
                    <p className="info-note">Send heartbeats to remain ONLINE and receive jobs. Timeout: 30 seconds.</p>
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

            {/* Register Form */}
            {notRegistered && (
                <div className="card">
                    <h3>Register Compute Node</h3>
                    <form onSubmit={register}>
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
                            <input type="text" placeholder="e.g. NVIDIA RTX 3080" value={gpu} onChange={e => setGpu(e.target.value)} />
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
                            {regLoading ? 'Registering…' : 'Register Node'}
                        </button>
                    </form>
                </div>
            )}
        </div>
    )
}

// ─── Activity Tab ─────────────────────────────────────────────────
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
                <h2>Job Activity</h2>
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

// ─── Earnings Tab ─────────────────────────────────────────────────
function EarningsTab({ credits }) {
    const [node, setNode] = useState(null)

    useEffect(() => {
        api.get('/providers/me').then(r => setNode(r.data)).catch(() => { })
    }, [])

    return (
        <div>
            <div className="section-header"><h2>Earnings</h2></div>
            <div className="wallet-hero">
                <div className="wallet-label">Total Earnings</div>
                <div className="wallet-amount">{credits !== null ? Number(credits).toFixed(4) : '—'} Cr</div>
                <div className="wallet-sub">After 15% platform fee</div>
            </div>
            {node && (
                <div className="card">
                    <h3>Pricing Configuration</h3>
                    <div className="detail-grid">
                        <div className="detail-item"><span className="detail-label">CPU Rate</span><span className="detail-value">{node.price_cpu_per_min} Cr / CPU·min</span></div>
                        <div className="detail-item"><span className="detail-label">RAM Rate</span><span className="detail-value">{node.price_ram_mb_per_min} Cr / MB·min</span></div>
                        {node.gpu_name && <div className="detail-item"><span className="detail-label">GPU Rate</span><span className="detail-value">{node.price_gpu_per_min} Cr / GPU·min</span></div>}
                        <div className="detail-item"><span className="detail-label">Platform Fee</span><span className="detail-value">15% (auto-deducted)</span></div>
                    </div>
                </div>
            )}
        </div>
    )
}

// ─── Provider Page ────────────────────────────────────────────────
export default function Provider() {
    const [activeTab, setActiveTab] = useState('node')
    const [credits, setCredits] = useState(null)

    const fetchCredits = useCallback(async () => {
        try { const r = await api.get('/auth/wallet'); setCredits(r.data.balance_credits) } catch { }
    }, [])

    useEffect(() => {
        fetchCredits()
        const t = setInterval(fetchCredits, 15000)
        return () => clearInterval(t)
    }, [fetchCredits])

    const tabs = [
        { id: 'node', icon: '🖥️', label: 'My Node' },
        { id: 'activity', icon: '📊', label: 'Activity' },
        { id: 'earnings', icon: '💰', label: 'Earnings' },
    ]

    return (
        <>
            <Navbar credits={credits} />
            <div className="page-layout">
                <aside className="sidebar">
                    <nav className="sidebar-nav">
                        {tabs.map(t => (
                            <button key={t.id} className={`sidebar-link ${activeTab === t.id ? 'active' : ''}`} onClick={() => setActiveTab(t.id)}>
                                <span className="sidebar-icon">{t.icon}</span> {t.label}
                            </button>
                        ))}
                    </nav>
                </aside>
                <main className="main-content">
                    {activeTab === 'node' && <NodeTab />}
                    {activeTab === 'activity' && <ActivityTab />}
                    {activeTab === 'earnings' && <EarningsTab credits={credits} />}
                </main>
            </div>
        </>
    )
}
