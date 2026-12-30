import { createContext, useContext, useEffect, useState } from 'react'
import { api } from '../services/api'

const AuthContext = createContext(null)
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => { api('/auth/me').then(data => setUser(data.user)).catch(() => setUser(null)).finally(() => setLoading(false)) }, [])
  const login = async (values, adminOnly = false) => { const data = await api(adminOnly ? '/auth/admin-login' : '/auth/login', { method: 'POST', body: values }); setUser(data.user); return data }
  const register = async (values) => { const data = await api('/auth/register', { method: 'POST', body: values }); setUser(data.user); return data }
  const logout = async () => { await api('/auth/logout', { method: 'POST' }); setUser(null) }
  return <AuthContext.Provider value={{ user, loading, login, register, logout }}>{children}</AuthContext.Provider>
}
export const useAuth = () => useContext(AuthContext)
