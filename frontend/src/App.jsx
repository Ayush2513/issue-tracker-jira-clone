import { useEffect, useState } from 'react'
import { AuthProvider, useAuth } from './context/AuthContext'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'

function Shell() {
  const { user, loading } = useAuth()
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const navigate = (to) => { window.history.pushState({}, '', to); setPath(to) }
  if (loading) return <div className="loading-screen"><span className="brand-mark">T</span><span>Loading your workspace…</span></div>
  if (!user) return path === '/register' ? <Register navigate={navigate} /> : <Login navigate={navigate} adminOnly={path === '/admin/login'} />
  return <Dashboard user={user} navigate={navigate} />
}

export default function App() {
  return <AuthProvider><Shell /></AuthProvider>
}
