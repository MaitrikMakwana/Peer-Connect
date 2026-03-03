import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import './Navbar.css'

export default function Navbar({ credits }) {
    const { user, logout } = useAuth()
    const navigate = useNavigate()

    const handleLogout = () => {
        logout()
        navigate('/')
    }

    return (
        <nav className="navbar">
            <div className="nav-brand" onClick={() => navigate(user?.role === 'provider' ? '/provider' : '/dashboard')}>
                <span className="nav-logo">⚡</span>
                <span className="nav-title">PeerCloud</span>
                {user?.role === 'provider' && <span className="nav-badge">Provider</span>}
            </div>
            <div className="nav-right">
                <div className="nav-credits">
                    <span className="credits-label">{user?.role === 'provider' ? 'Earnings' : 'Credits'}</span>
                    <span className="credits-value">
                        {credits !== null ? `${Number(credits).toFixed(2)} Cr` : '—'}
                    </span>
                </div>
                <div className="nav-user-badge">{user?.name?.charAt(0).toUpperCase()}</div>
                <span className="nav-name">{user?.name}</span>
                <button className="btn btn-ghost btn-sm" onClick={handleLogout}>Logout</button>
            </div>
        </nav>
    )
}
