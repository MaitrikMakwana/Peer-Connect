import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import './Auth.css'

export default function Auth() {
    const [tab, setTab] = useState('login')
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')
    const { login, register } = useAuth()
    const navigate = useNavigate()

    // Login state
    const [loginEmail, setLoginEmail] = useState('')
    const [loginPassword, setLoginPassword] = useState('')

    // Register state
    const [regName, setRegName] = useState('')
    const [regEmail, setRegEmail] = useState('')
    const [regPassword, setRegPassword] = useState('')

    const handleLogin = async e => {
        e.preventDefault()
        setLoading(true); setError('')
        try {
            await login(loginEmail, loginPassword)
            navigate('/dashboard')
        } catch (err) {
            setError(err.response?.data?.detail || 'Login failed')
        } finally {
            setLoading(false)
        }
    }

    const handleRegister = async e => {
        e.preventDefault()
        setLoading(true); setError('')
        try {
            await register(regName, regEmail, regPassword)
            setSuccess('Account created! Please sign in.')
            setTab('login')
            setLoginEmail(regEmail)
        } catch (err) {
            setError(err.response?.data?.detail || 'Registration failed')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="auth-page">
            <div className="auth-bg">
                <div className="auth-glow" />
                <div className="auth-glow auth-glow-2" />
            </div>
            <div className="auth-container">
                <div className="auth-card">
                    <div className="auth-logo">
                        <div className="logo-icon">⚡</div>
                        <h1 className="logo-text">PeerCloud</h1>
                        <p className="logo-sub">Community-Owned Cloud Compute</p>
                    </div>

                    <div className="auth-tabs">
                        <button className={`tab-btn ${tab === 'login' ? 'active' : ''}`} onClick={() => { setTab('login'); setError(''); setSuccess('') }}>Login</button>
                        <button className={`tab-btn ${tab === 'register' ? 'active' : ''}`} onClick={() => { setTab('register'); setError(''); setSuccess('') }}>Register</button>
                    </div>

                    {success && <div className="status-msg success">{success}</div>}
                    {error && <div className="status-msg error">{error}</div>}

                    {tab === 'login' && (
                        <form onSubmit={handleLogin}>
                            <div className="form-group">
                                <label>Email</label>
                                <input type="email" placeholder="you@example.com" value={loginEmail} onChange={e => setLoginEmail(e.target.value)} required />
                            </div>
                            <div className="form-group">
                                <label>Password</label>
                                <input type="password" placeholder="••••••••" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} required />
                            </div>
                            <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
                                {loading ? '...' : 'Sign In'}
                            </button>
                        </form>
                    )}

                    {tab === 'register' && (
                        <form onSubmit={handleRegister}>
                            <div className="form-group">
                                <label>Full Name</label>
                                <input type="text" placeholder="John Doe" value={regName} onChange={e => setRegName(e.target.value)} required />
                            </div>
                            <div className="form-group">
                                <label>Email</label>
                                <input type="email" placeholder="you@example.com" value={regEmail} onChange={e => setRegEmail(e.target.value)} required />
                            </div>
                            <div className="form-group">
                                <label>Password</label>
                                <input type="password" placeholder="Min. 6 characters" minLength={6} value={regPassword} onChange={e => setRegPassword(e.target.value)} required />
                            </div>
                            <div className="peer-role-info">
                                <span className="peer-role-icon">🌐</span>
                                <span>Your account can both <strong>submit jobs</strong> and <strong>earn by sharing compute</strong></span>
                            </div>
                            <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
                                {loading ? '...' : 'Create Account'}
                            </button>
                        </form>
                    )}
                    <p className="auth-footer">Starts with 100 free credits on registration</p>
                </div>
            </div>
        </div>
    )
}
