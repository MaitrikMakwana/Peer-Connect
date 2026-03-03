import { createContext, useContext, useState, useEffect } from 'react'
import api from '../api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        const token = localStorage.getItem('pc_token')
        if (token) {
            const name = localStorage.getItem('pc_name')
            const role = localStorage.getItem('pc_role')
            const userId = localStorage.getItem('pc_user_id')
            setUser({ name, role, userId, token })
        }
        setLoading(false)
    }, [])

    const login = async (email, password) => {
        const res = await api.post('/auth/login', { email, password })
        const { access_token, role, name, user_id } = res.data
        localStorage.setItem('pc_token', access_token)
        localStorage.setItem('pc_role', role)
        localStorage.setItem('pc_name', name)
        localStorage.setItem('pc_user_id', user_id)
        setUser({ name, role, userId: user_id, token: access_token })
        return { role }
    }

    const register = async (name, email, password) => {
        await api.post('/auth/register', { name, email, password })
    }

    const logout = () => {
        localStorage.clear()
        setUser(null)
    }

    return (
        <AuthContext.Provider value={{ user, login, register, logout, loading }}>
            {children}
        </AuthContext.Provider>
    )
}

export const useAuth = () => useContext(AuthContext)
