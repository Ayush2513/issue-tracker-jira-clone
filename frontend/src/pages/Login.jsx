import { useState } from 'react'
import { useAuth } from '../context/AuthContext'

export default function Login({ navigate, adminOnly = false }) {
  const { login } = useAuth()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try { await login(form, adminOnly) }
    catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  return <main className="auth-page">
    <section className="auth-art"><div className="auth-art-content"><span className="brand-mark">T</span><div className="eyebrow">A calmer way to ship</div><h1>Make great work<br/>happen together.</h1><p>Plan, track, and deliver your team's best work in one place.</p><div className="art-board"><div className="art-board-top"><i/><i/><i/><span>TEAM WORKSPACE</span></div><div className="art-task"><b className="task-icon purple">✓</b><span>Polish onboarding flow</span><small>IN PROGRESS</small></div><div className="art-task"><b className="task-icon orange">+</b><span>Launch new dashboard</span><small>TO DO</small></div><div className="art-task"><b className="task-icon green">→</b><span>Review customer feedback</span><small>DONE</small></div></div></div></section>
    <section className="auth-form-wrap"><form className="auth-form" onSubmit={submit}>
      <div className="mobile-brand"><span className="brand-mark">T</span><b>teamflow</b></div>
      <div className="eyebrow">{adminOnly ? 'ADMIN ACCESS' : 'WELCOME BACK'}</div>
      <h2>{adminOnly ? 'Admin sign in' : 'Sign in to TeamFlow'}</h2>
      <p className="form-subtitle">{adminOnly ? 'Use the seeded administrator account to manage every issue.' : 'Enter your details to access your workspace.'}</p>
      {error && <div className="form-error" role="alert">{error}</div>}
      <label>Email address<input type="email" autoComplete="username" placeholder="you@company.com" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required/></label>
      <label>Password<input type="password" autoComplete="current-password" placeholder="Enter your password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required/></label>
      <button className="primary-button auth-submit" disabled={busy}>{busy ? 'Signing in...' : adminOnly ? 'Sign in as admin' : 'Sign in'} <span>→</span></button>
      <div className="auth-switch">{adminOnly ? <>Not an admin? <button type="button" className="text-button" onClick={() => navigate('/login')}>Member sign in</button></> : <>New to TeamFlow? <button type="button" className="text-button" onClick={() => navigate('/register')}>Create an account</button></>}</div>
      {!adminOnly && <div className="auth-switch admin-login-link">Workspace admin? <button type="button" className="text-button" onClick={() => navigate('/admin/login')}>Admin sign in</button></div>}
      <div className="auth-foot">By continuing, you agree to our <a href="#terms">Terms</a> and <a href="#privacy">Privacy Policy</a>.</div>
    </form></section>
  </main>
}
