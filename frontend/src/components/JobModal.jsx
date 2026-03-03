import { useEffect, useState } from 'react'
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

export default function JobModal({ jobId, onClose }) {
    const [job, setJob] = useState(null)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        api.get(`/jobs/${jobId}`)
            .then(r => setJob(r.data))
            .catch(() => { })
            .finally(() => setLoading(false))
    }, [jobId])

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-box" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h3>Job Details</h3>
                    <button className="modal-close" onClick={onClose}>✕</button>
                </div>
                <div className="modal-body">
                    {loading && <div className="loading-state"><div className="spinner" /></div>}
                    {!loading && job && (
                        <>
                            <div className="detail-grid">
                                <div className="detail-item full">
                                    <span className="detail-label">Job ID</span>
                                    <span className="detail-value mono">{job.id}</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">Status</span>
                                    <span className={`status-badge status-${job.status}`}>{STATUS_ICON[job.status]} {job.status.toUpperCase()}</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">Provider</span>
                                    <span className="detail-value mono">{job.provider_id ? job.provider_id.slice(0, 8) + '…' : '—'}</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">CPU Cores</span>
                                    <span className="detail-value">{job.req_cpu_cores}</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">RAM</span>
                                    <span className="detail-value">{job.req_ram_mb} MB</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">GPU</span>
                                    <span className="detail-value">{job.needs_gpu ? '✅ Required' : 'Not required'}</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">Max Runtime</span>
                                    <span className="detail-value">{job.max_runtime_min} min</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">Created</span>
                                    <span className="detail-value">{formatDate(job.created_at)}</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">Started</span>
                                    <span className="detail-value">{formatDate(job.started_at)}</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">Finished</span>
                                    <span className="detail-value">{formatDate(job.finished_at)}</span>
                                </div>
                                {job.fail_reason && (
                                    <div className="detail-item full">
                                        <span className="detail-label">Failure Reason</span>
                                        <span className="detail-value error-text">{job.fail_reason}</span>
                                    </div>
                                )}
                            </div>

                            {job.metrics && (
                                <div className="metrics-block">
                                    <h4>💳 Billing</h4>
                                    <div className="detail-grid">
                                        <div className="detail-item">
                                            <span className="detail-label">Runtime</span>
                                            <span className="detail-value">{job.metrics.runtime_seconds.toFixed(1)}s</span>
                                        </div>
                                        <div className="detail-item">
                                            <span className="detail-label">CPU·min Billed</span>
                                            <span className="detail-value">{job.metrics.billed_cpu_core_minutes.toFixed(2)}</span>
                                        </div>
                                        <div className="detail-item">
                                            <span className="detail-label">RAM·min Billed</span>
                                            <span className="detail-value">{job.metrics.billed_ram_mb_minutes.toFixed(2)} MB·min</span>
                                        </div>
                                        <div className="detail-item">
                                            <span className="detail-label">Total Cost</span>
                                            <span className="detail-value highlight">{job.metrics.total_cost_credits.toFixed(6)} Cr</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {job.status === 'completed' && (
                                <div className="modal-actions">
                                    <button onClick={() => downloadFile(job.id, 'logs')} className="btn btn-primary">📄 Download Logs</button>
                                    <button onClick={() => downloadFile(job.id, 'output')} className="btn btn-secondary">📥 Download Output</button>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    )
}
