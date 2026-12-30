import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../services/api'
import { socket } from '../services/socket'
import { useAuth } from '../context/AuthContext'

const STATUSES = ['open', 'in_progress', 'resolved', 'closed']
const PRIORITIES = ['lowest', 'low', 'medium', 'high', 'highest']
const LABELS = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' }
const initials = (name = '') => name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || 'TF'
const dateValue = (date) => date ? new Date(date).toISOString().slice(0, 10) : ''
const isOverdue = (date, status) => date && status !== 'closed' && new Date(date) < new Date(new Date().toDateString())
const canReachStatus = (current, target) => target === current || (target === 'open' && ['resolved', 'closed'].includes(current)) || STATUSES.indexOf(target) > STATUSES.indexOf(current)
const nextStatuses = () => STATUSES
const transitionPath = (current, target) => {
  if (current === target) return [target]
  if (target === 'open' && ['resolved', 'closed'].includes(current)) return ['open']
  const from = STATUSES.indexOf(current)
  const to = STATUSES.indexOf(target)
  if (from < 0 || to <= from) throw new Error('Issues move forward through the workflow. Resolved and closed issues can be reopened.')
  return STATUSES.slice(from + 1, to + 1)
}
const freshForm = () => ({ title: '', description: '', priority: 'medium', status: 'open', assignee: '', dueDate: '' })
const formatEditorNames = (names) => names.length < 2 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

function EditingBadge({ names }) {
  if (!names.length) return null
  return <div className="editing-badge">✎ {formatEditorNames(names)} {names.length === 1 ? 'is' : 'are'} editing</div>
}

function ProfileMenu({ user, onLogout }) {
  return <details className="profile-menu-wrap">
    <summary className="avatar top-avatar" aria-label="Open profile menu" title="Your profile">{initials(user.name)}</summary>
    <div className="profile-popover">
      <div className="profile-popover-head"><span className="avatar profile-popover-avatar">{initials(user.name)}</span><span className="profile-popover-identity"><strong>{user.name}</strong><span>{user.email}</span><small>{user.role === 'admin' ? 'Administrator' : 'Member'}</small></span></div>
      <button type="button" className="profile-signout" onClick={onLogout}>Sign out</button>
    </div>
  </details>
}

function IssueModal({ issue, users, otherEditors, onClose, onSave }) {
  const [form, setForm] = useState(issue ? { title: issue.title, description: issue.description || '', priority: issue.priority, status: issue.status, assignee: issue.assignee?._id || '', dueDate: dateValue(issue.dueDate) } : freshForm())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const editingStopRef = useRef(null)
  useEffect(() => {
    if (!issue?._id) return undefined
    let editing = true
    const announceEditing = () => {
      if (editing && socket.connected) socket.emit('editing:start', issue._id)
    }
    const stopEditing = () => {
      if (!editing) return
      editing = false
      socket.off('connect', announceEditing)
      if (socket.connected) socket.emit('editing:stop')
    }
    editingStopRef.current = stopEditing
    socket.on('connect', announceEditing)
    announceEditing()
    return () => {
      stopEditing()
      if (editingStopRef.current === stopEditing) editingStopRef.current = null
    }
  }, [issue?._id])
  function set(field, value) { setForm((current) => ({ ...current, [field]: value })) }
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('')
    try { await onSave(form, issue?.version); editingStopRef.current?.(); onClose() }
    catch (err) { setError(err.message); if (err.status === 409) setError('Someone saved a newer version. Close this dialog, refresh the list, then reopen the issue.') }
    finally { setBusy(false) }
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><form className="issue-modal task-modal" role="dialog" aria-modal="true" aria-labelledby="issue-modal-title" onSubmit={submit}>
    <div className="modal-head"><div><div className="eyebrow">{issue ? 'ISSUE DETAILS' : 'NEW WORK ITEM'}</div><h2 id="issue-modal-title">{issue ? 'Edit issue' : 'Create an issue'}</h2></div><button type="button" className="modal-close" aria-label="Close dialog" onClick={onClose}>×</button></div>
    {issue && otherEditors.length > 0 && <div className="editing-warning" role="status" aria-live="polite" aria-atomic="true">{formatEditorNames(otherEditors)} {otherEditors.length === 1 ? 'is' : 'are'} editing this too. Check with them before saving.</div>}
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Title<input autoFocus maxLength="160" placeholder="What needs to get done?" value={form.title} onChange={(event) => set('title', event.target.value)} required/></label>
    <label>Description<textarea rows="4" maxLength="5000" placeholder="Add context and acceptance criteria…" value={form.description} onChange={(event) => set('description', event.target.value)}/></label>
    <div className="modal-fields"><label>Priority<select value={form.priority} onChange={(event) => set('priority', event.target.value)}>{PRIORITIES.map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></label>
    {issue && <label>Status<select value={form.status} onChange={(event) => set('status', event.target.value)}>{STATUSES.map((value) => <option key={value} value={value} disabled={!canReachStatus(issue.status, value)}>{LABELS[value]}</option>)}</select></label>}</div>
    <div className="modal-fields"><label>Assignee<select value={form.assignee} onChange={(event) => set('assignee', event.target.value)}><option value="">Unassigned</option>{users.map((member) => <option key={member._id} value={member._id}>{member.name}{member.role === 'admin' ? ' · Admin' : ''}</option>)}</select></label><label>Due date<input type="date" value={form.dueDate} onChange={(event) => set('dueDate', event.target.value)}/></label></div>
    <div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? 'Saving…' : issue ? 'Save changes' : 'Create issue'}</button></div>
  </form></div>
}

function ActivityPanel({ onClose }) {
  const [activities, setActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { const data = await api('/activity?limit=30'); setActivities(data.activities) }
    catch (err) { setError(err.message) }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { load(); socket.on('issue:changed', load); return () => socket.off('issue:changed', load) }, [load])
  const ago = (date) => {
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000))
    if (minutes < 1) return 'Just now'
    if (minutes < 60) return `${minutes} min ago`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`
    return new Date(date).toLocaleDateString()
  }
  return <div className="activity-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><aside className="activity-panel" role="dialog" aria-modal="true" aria-labelledby="activity-title"><div className="activity-panel-head"><div><div className="eyebrow">TEAM HISTORY</div><h2 id="activity-title">Recent activity</h2><p>See what changed across your issue board.</p></div><button className="modal-close" aria-label="Close activity" onClick={onClose}>×</button></div>{error && <div className="inline-error" role="alert"><span>{error}</span><button onClick={load}>Retry</button></div>}{loading ? <div className="activity-state"><span className="spinner"/>Loading activity…</div> : activities.length === 0 ? <div className="activity-state"><span className="empty-state-icon">◷</span><h3>No activity yet</h3><p>Create or update an issue to start the team history.</p></div> : <div className="activity-list">{activities.map((item) => <article className="activity-item" key={item._id}><span className={`activity-mark ${item.action}`}>{item.action === 'created' ? '+' : item.action === 'deleted' ? '−' : '↻'}</span><div className="activity-copy"><p><b>{item.actor?.name || 'A teammate'}</b> {item.action} <strong>{item.issueTitle}</strong></p><time dateTime={item.createdAt}>{ago(item.createdAt)}</time></div></article>)}</div>}</aside></div>
}

export default function Dashboard({ user }) {
  const { logout } = useAuth()
  const [issues, setIssues] = useState([])
  const [stats, setStats] = useState({ counts: { open: 0, in_progress: 0, resolved: 0, closed: 0 }, overdue: 0, total: 0 })
  const [users, setUsers] = useState([])
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [priority, setPriority] = useState('all')
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modalIssue, setModalIssue] = useState(undefined)
  const [live, setLive] = useState(false)
  const [editorEntries, setEditorEntries] = useState([])
  const [activityOpen, setActivityOpen] = useState(false)

  useEffect(() => { const timer = window.setTimeout(() => { setQuery(search.trim()); setPage(1) }, 250); return () => window.clearTimeout(timer) }, [search])
  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: '12', status, priority, search: query })
      const [list, summary, team] = await Promise.all([api(`/issues?${params}`), api('/issues/stats'), api('/users')])
      const safePages = Math.max(1, list.pages)
      if (page > safePages) { setPage(safePages); return }
      setIssues(list.issues); setPages(safePages); setTotal(list.total); setStats(summary); setUsers(team.users)
    } catch (err) { setError(err.message) }
    finally { if (showSpinner) setLoading(false) }
  }, [page, priority, query, status])
  const loadRef = useRef(load)
  useEffect(() => { loadRef.current = load }, [load])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    socket.connect()
    const onChange = () => { loadRef.current(false) }
    const onEditingList = (list) => setEditorEntries(Array.isArray(list) ? list.filter((editor) => editor.socketId !== socket.id) : [])
    const onConnect = () => { setLive(true); setEditorEntries([]) }
    const onDisconnect = () => { setLive(false); setEditorEntries([]) }
    socket.on('issue:changed', onChange); socket.on('editing:list', onEditingList); socket.on('connect', onConnect); socket.on('disconnect', onDisconnect)
    return () => { socket.off('issue:changed', onChange); socket.off('editing:list', onEditingList); socket.off('connect', onConnect); socket.off('disconnect', onDisconnect); socket.disconnect() }
  }, [])

  const getEditorNames = (issueId) => [...new Set(editorEntries.filter((editor) => editor.issueId === issueId).map((editor) => editor.name).filter(Boolean))]

  const saveIssue = async (form, version) => {
    if (version === undefined) {
      await api('/issues', { method: 'POST', body: { ...form, assignee: form.assignee || null, dueDate: form.dueDate || null } })
    } else {
      let currentIssue = modalIssue
      const path = transitionPath(currentIssue.status, form.status)
      for (const nextStatus of path) {
        const data = await api(`/issues/${currentIssue._id}`, { method: 'PATCH', body: { ...form, status: nextStatus, assignee: form.assignee || null, dueDate: form.dueDate || null, version: currentIssue.version ?? version } })
        currentIssue = data.issue
      }
    }
    await load(false)
  }
  async function changeStatus(issue, next) {
    try {
      let updatedIssue = issue
      for (const nextStatus of transitionPath(issue.status, next)) {
        const data = await api(`/issues/${issue._id}`, { method: 'PATCH', body: { status: nextStatus, version: updatedIssue.version } })
        updatedIssue = data.issue
      }
      setIssues((items) => items.map((item) => item._id === issue._id ? updatedIssue : item))
      load(false)
    } catch (err) { setError(err.status === 409 ? 'This issue changed in another session. The board has been refreshed.' : err.message); if (err.status === 409) load(false) }
  }
  async function deleteIssue(issue) {
    if (!window.confirm(`Delete “${issue.title}”? This cannot be undone.`)) return
    try { await api(`/issues/${issue._id}`, { method: 'DELETE' }); await load(false) }
    catch (err) { setError(err.message) }
  }
  const statusCards = useMemo(() => STATUSES.map((value) => ({ status: value, issues: issues.filter((issue) => issue.status === value) })), [issues])
  const openCount = stats.counts.open + stats.counts.in_progress

  return <div className="app-shell"><aside className="sidebar"><div className="sidebar-brand"><span className="brand-mark">T</span><span>teamflow</span><span className="workspace-switch">⌄</span></div><div className="workspace-label">WORKSPACE</div><div className="nav-item selected"><span>▦</span> Issue board</div><button className="nav-item activity-nav" onClick={() => setActivityOpen(true)}><span>◷</span> Activity <span className="nav-count">History</span></button><div className="sidebar-divider"/><div className="workspace-label">YOUR TEAM</div><div className="team-members">{users.slice(0, 5).map((member) => <div className="team-member" key={member._id}><span className="avatar">{initials(member.name)}</span><span>{member.name}</span>{member.role === 'admin' && <span className="role-mini">Admin</span>}</div>)}</div><div className="sidebar-bottom"><div className="help-card"><span className="help-icon">✦</span><b>Team tracker</b><small>Keep ownership and due dates clear.</small></div><button className="profile-row" onClick={logout}><span className="avatar">{initials(user.name)}</span><span className="profile-name"><b>{user.name} <i className={`role-pill ${user.role}`}>{user.role}</i></b><small>{user.email}</small></span><span className="profile-menu">⇥</span></button></div></aside>
    <main className="main-content"><header className="topbar"><div className="breadcrumbs"><span>Team workspace</span><i>/</i><b>Issues</b></div><div className="top-actions"><span className={`live-status ${live ? 'connected' : ''}`}><i/>{live ? 'Live updates on' : 'Connecting…'}</span><ProfileMenu user={user} onLogout={logout} /></div></header>
      <section className="page-content"><div className="page-heading"><div><div className="eyebrow">TEAM ISSUE TRACKER</div><h1>Project board</h1><p>See what needs attention and keep work moving.</p></div><button className="primary-button create-button" onClick={() => setModalIssue(null)}>＋ Create issue</button></div>
        <div className="summary-row"><div className="summary-card"><div className="summary-label">OPEN WORK <span className="summary-icon violet">◷</span></div><div className="summary-value">{openCount}<span className="summary-change">open or in progress</span></div><div className="summary-track"><i style={{ width: `${stats.total ? (openCount / stats.total) * 100 : 0}%` }}/></div></div><div className="summary-card"><div className="summary-label">CLOSED <span className="summary-icon mint">✓</span></div><div className="summary-value">{stats.counts.closed}<span className="summary-change">issues completed</span></div><div className="summary-track mint-track"><i style={{ width: `${stats.total ? (stats.counts.closed / stats.total) * 100 : 0}%` }}/></div></div><div className="summary-card"><div className="summary-label">OVERDUE <span className="summary-icon amber">!</span></div><div className="summary-value">{stats.overdue}<span className="summary-change">past due and not closed</span></div><div className="summary-note">{stats.overdue ? 'Review due dates with your team.' : 'You’re all caught up on due dates.'}</div></div></div>
        <div className="board-heading"><div><h2>Issues</h2><p>Move each issue through open, in progress, resolved, and closed.</p></div><div className="board-tools"><label className="filter-select">Status<select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="all">All statuses</option>{STATUSES.map((value) => <option key={value} value={value}>{LABELS[value]}</option>)}</select></label><label className="filter-select">Priority<select value={priority} onChange={(event) => { setPriority(event.target.value); setPage(1) }}><option value="all">All priorities</option>{PRIORITIES.map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></label><label className="issue-search"><span>⌕</span><input placeholder="Search titles" value={search} onChange={(event) => setSearch(event.target.value)}/></label></div></div>
        {error && <div className="inline-error" role="alert"><span>{error}</span><button onClick={() => load()} aria-label="Retry loading issues">Retry</button></div>}
        {loading ? <div className="board-loading"><span className="spinner"/>Loading issues…</div> : total === 0 ? <div className="empty-state"><span className="empty-state-icon">▤</span><h3>{query || status !== 'all' || priority !== 'all' ? 'No issues match these filters' : 'Your board is ready for its first issue'}</h3><p>{query || status !== 'all' || priority !== 'all' ? 'Try another search or clear a filter.' : 'Add a title, set an owner, and give the team a clear next step.'}</p>{query || status !== 'all' || priority !== 'all' ? <button className="cancel-button" onClick={() => { setSearch(''); setStatus('all'); setPriority('all') }}>Clear filters</button> : <button className="primary-button" onClick={() => setModalIssue(null)}>Create the first issue</button>}</div> : <><div className="kanban-board task-board">{statusCards.map(({ status: columnStatus, issues: columnIssues }) => <section className="board-column" key={columnStatus}><div className="column-title"><span className={`column-indicator status-dot-${columnStatus}`}/><h3>{LABELS[columnStatus]}</h3><span className="column-count">{stats.counts[columnStatus]}</span></div><div className="issue-list">{columnIssues.map((issue) => <article className="issue-card task-card" key={issue._id}><div className="issue-card-top"><span className="issue-type">{issue.priority === 'highest' ? '!' : '•'}</span><span className="issue-key">ISSUE-{issue._id.slice(-5).toUpperCase()}</span><button className="issue-menu" title="Edit issue" aria-label={`Edit ${issue.title}`} onClick={() => setModalIssue(issue)}>Edit</button></div><EditingBadge names={getEditorNames(issue._id)} /><h4>{issue.title}</h4>{issue.description && <p className="issue-description">{issue.description}</p>}<div className="issue-tags"><span className={`priority-tag priority-${issue.priority}`}><i>●</i>{issue.priority}</span>{issue.dueDate && <span className={`due-tag ${isOverdue(issue.dueDate, issue.status) ? 'overdue' : ''}`}>Due {new Date(issue.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>}</div><div className="issue-footer"><span className="issue-assignee"><span className="avatar issue-avatar">{initials(issue.assignee?.name || issue.reporter?.name)}</span><span>{issue.assignee?.name || 'Unassigned'}</span></span><select aria-label={`Move ${issue.title}`} value={issue.status} onChange={(event) => changeStatus(issue, event.target.value)}>{nextStatuses(issue.status).map((value) => <option key={value} value={value}>{LABELS[value]}</option>)}</select></div>{user.role === 'admin' && <button className="admin-delete" onClick={() => deleteIssue(issue)}>Delete issue</button>}</article>)}{columnIssues.length === 0 && <div className="empty-column">No issues in {LABELS[columnStatus].toLowerCase()}.</div>}</div></section>)}</div><div className="pagination"><span>{total === 0 ? 'No issues' : `Showing ${(page - 1) * 12 + 1}–${Math.min(page * 12, total)} of ${total} issues`}</span><div><button disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>← Previous</button><span>Page {page} of {pages}</span><button disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next →</button></div></div></>}
      </section></main>{modalIssue !== undefined && <IssueModal issue={modalIssue} users={users} otherEditors={modalIssue ? getEditorNames(modalIssue._id) : []} onClose={() => setModalIssue(undefined)} onSave={saveIssue} />}{activityOpen && <ActivityPanel onClose={() => setActivityOpen(false)} />}</div>
}
