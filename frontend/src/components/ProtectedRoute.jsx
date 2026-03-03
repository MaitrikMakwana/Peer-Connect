import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function ProtectedRoute({ children, allowedRoles }) {
    const { user, loading } = useAuth()

    if (loading) return <div className="full-page-loader"><div className="spinner" /></div>
    if (!user) return <Navigate to="/" replace />
    if (allowedRoles && !allowedRoles.includes(user.role)) return <Navigate to="/" replace />
    return children
}
