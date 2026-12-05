import { useCallback, useEffect, useState } from 'react'
import './App.css'

const API_ROOT = import.meta.env.VITE_API_URL || '/api'

async function request(path, { token, ...options } = {}) {
  const response = await fetch(`${API_ROOT}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.detail || `Request failed (${response.status})`)
  }
  return response.status === 204 ? null : response.json()
}

async function fetchScreenData(screen, token) {
  const paths = {
    Dashboard: '/dashboard',
    Projects: '/projects',
    Tasks: '/tasks',
    Reports: '/reports',
    Users: '/users',
    'Roles & Permissions': '/roles',
    'System Settings': '/settings',
    'Audit Logs': '/audit-logs',
    Profile: '/auth/me',
  }
  if (!paths[screen]) return null
  const result = await request(paths[screen], { token })
  if (screen !== 'Roles & Permissions') return result
  const permissions = await request('/permissions', { token })
  return { roles: result, permissions }
}

const mainItems = [
  ['Dashboard', '◫'],
  ['Projects', '▧'],
  ['Tasks', '☷'],
  ['Reports', '▥'],
]

const adminItems = [
  ['Users', '♙'],
  ['Roles & Permissions', '♧'],
  ['System Settings', '⚙'],
  ['Audit Logs', '◷'],
]

const permissionLabels = {
  'dashboard:view': 'View dashboard',
  'projects:read': 'View projects',
  'projects:manage': 'Manage projects',
  'tasks:read': 'View tasks',
  'tasks:manage': 'Manage tasks',
  'reports:read': 'View reports',
  'users:read': 'View users',
  'users:manage': 'Manage users',
  'roles:manage': 'Manage roles & permissions',
  'settings:manage': 'Manage system settings',
  'audit:read': 'View audit logs',
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('workhub_token'))
  const [user, setUser] = useState(null)
  const [today] = useState(() => new Date())
  const [menus, setMenus] = useState({ main: [], administration: [] })
  const [screen, setScreen] = useState('Dashboard')
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [selectedTask, setSelectedTask] = useState(null)
  const [taskData, setTaskData] = useState(null)
  const [taskRefresh, setTaskRefresh] = useState(0)
  const userId = user?.id

  const notify = useCallback((message) => {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3500)
  }, [])

  const signOut = useCallback(() => {
    localStorage.removeItem('workhub_token')
    setToken(null)
    setUser(null)
    setData(null)
    setScreen('Dashboard')
  }, [])

  function navigateTo(nextScreen) {
    setData(null)
    setScreen(nextScreen)
  }

  useEffect(() => {
    if (!token) return
    let active = true
    Promise.all([
      request('/auth/me', { token }),
      request('/menus', { token }),
    ])
      .then(([profile, navigation]) => {
        if (!active) return
        setUser(profile)
        setMenus(navigation)
      })
      .catch((error) => {
        if (!active) return
        localStorage.removeItem('workhub_token')
        setToken(null)
        setUser(null)
        notify(error.message)
      })
    return () => { active = false }
  }, [token, notify])

  const refresh = useCallback(async () => {
    if (!token || !userId) return
    try {
      const result = await fetchScreenData(screen, token)
      if (screen === 'Profile') setUser(result)
      setData(result)
    } catch (error) {
      notify(error.message)
    }
  }, [notify, screen, token, userId])

  useEffect(() => {
    if (!token || !userId) return
    let active = true
    fetchScreenData(screen, token)
      .then((result) => {
        if (!active) return
        if (screen === 'Profile') setUser(result)
        setData(result)
      })
      .catch((error) => {
        if (active) notify(error.message)
      })
    return () => { active = false }
  }, [notify, screen, token, userId])

  useEffect(() => {
    if (!selectedTask || !token) return
    Promise.all([
      request(`/tasks/${selectedTask.id}`, { token }),
      request(`/tasks/${selectedTask.id}/comments`, { token }),
      request(`/tasks/${selectedTask.id}/time-logs`, { token }),
      request(`/tasks/${selectedTask.id}/history`, { token }),
    ])
      .then(([task, comments, logs, history]) => setTaskData({ task, comments, logs, history }))
      .catch((error) => notify(error.message))
  }, [selectedTask, taskRefresh, token, notify])

  async function submitLogin(event) {
    event.preventDefault()
    setBusy(true)
    try {
      const values = Object.fromEntries(new FormData(event.currentTarget))
      const result = await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      })
      localStorage.setItem('workhub_token', result.access_token)
      setToken(result.access_token)
      navigateTo('Dashboard')
    } catch (error) {
      notify(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function mutate(path, method, values, successMessage) {
    try {
      await request(path, {
        token,
        method,
        body: values === undefined ? undefined : JSON.stringify(values),
      })
      notify(successMessage)
      await refresh()
      return true
    } catch (error) {
      notify(error.message)
      return false
    }
  }

  const allowed = useCallback((permission) => user?.is_admin || user?.permissions.includes(permission), [user])
  const isAdminSection = menus.administration.some((item) => item === screen)

  if (!user) {
    return (
      <main className="login-page">
        <section className="login-card">
          <div className="brand-mark">W</div>
          <p className="eyebrow">WORKHUB WORKSPACE</p>
          <h1>Good work starts here.</h1>
          <p className="muted">Sign in to your project workspace.</p>
          <form className="stack-form login-form" onSubmit={submitLogin}>
            <label>Email or username<input autoComplete="username" name="login" required placeholder="you@company.com" /></label>
            <label>Password<input autoComplete="current-password" name="password" type="password" required placeholder="Enter your password" /></label>
            <button className="button button-primary full-width" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <span>→</span></button>
          </form>
          <p className="login-footnote">Need access? Ask your administrator to onboard your account.</p>
        </section>
        {notice && <div className="toast">{notice}</div>}
      </main>
    )
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); navigateTo('Dashboard') }}>
          <span className="brand-mark">W</span><span>work<span className="brand-light">hub</span></span>
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="nav-list" aria-label="Main navigation">
          {mainItems.filter(([label]) => menus.main.includes(label)).map(([label, icon]) => (
            <NavButton key={label} label={label} icon={icon} active={screen === label} onClick={() => navigateTo(label)} />
          ))}
        </nav>
        {menus.administration.length > 0 && (
          <>
            <div className="workspace-label admin-label">ADMINISTRATION</div>
            <nav className="nav-list" aria-label="Administration">
              {adminItems.filter(([label]) => menus.administration.includes(label)).map(([label, icon]) => (
                <NavButton key={label} label={label === 'Users' ? 'User Onboard' : label} icon={icon} active={screen === label} onClick={() => navigateTo(label)} />
              ))}
            </nav>
          </>
        )}
        <div className="sidebar-bottom">
          <button className={`profile-shortcut ${screen === 'Profile' ? 'active' : ''}`} onClick={() => navigateTo('Profile')}>
            <span className="avatar">{user.username.slice(0, 1).toUpperCase()}</span>
            <span className="profile-shortcut-text"><strong>{user.username}</strong><small>{user.role}</small></span>
            <span className="more-mark">···</span>
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><b>/</b><strong>{screen}</strong></div>
          <div className="topbar-actions">
            <span className="today-label">{today.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
            <button className="avatar top-avatar" title="Open profile" onClick={() => navigateTo('Profile')}>{user.username.slice(0, 1).toUpperCase()}</button>
            <button className="text-button" onClick={signOut}>Sign out</button>
          </div>
        </header>
        <section className="content-area">
          {busy && <div className="loading-bar" />}
          {screen === 'Dashboard' && <DashboardPage data={data} onTask={setSelectedTask} date={today} />}
          {screen === 'Projects' && <ProjectsPage data={data} token={token} notify={notify} onSubmit={(values) => mutate('/projects', 'POST', values, 'Project created.')} canManage={allowed('projects:manage')} />}
          {screen === 'Tasks' && <TasksPage data={data} token={token} user={user} canManage={allowed('tasks:manage')} onTask={setSelectedTask} onRefresh={refresh} notify={notify} />}
          {screen === 'Reports' && <ReportsPage data={data} />}
          {screen === 'Users' && <UsersPage data={data} token={token} onRefresh={refresh} notify={notify} />}
          {screen === 'Roles & Permissions' && <RolesPage data={data} onRefresh={refresh} notify={notify} token={token} />}
          {screen === 'System Settings' && <SettingsPage data={data} onSubmit={(values) => mutate(`/settings/${encodeURIComponent(values.key)}`, 'PUT', { value: values.value }, 'Setting saved.')} />}
          {screen === 'Audit Logs' && <AuditPage data={data} />}
          {screen === 'Profile' && <ProfilePage data={data} onSubmit={(values) => mutate('/auth/me', 'PATCH', values, 'Profile updated.')} />}
          {isAdminSection && data === null && <div className="empty-state">Loading administration data…</div>}
        </section>
      </main>
      {selectedTask && <TaskDetails taskData={taskData} token={token} onClose={() => { setSelectedTask(null); setTaskData(null) }} onRefresh={() => setTaskRefresh((value) => value + 1)} notify={notify} />}
      {notice && <div className="toast" role="status">{notice}</div>}
    </div>
  )
}

function NavButton({ label, icon, active, onClick }) {
  return <button className={`nav-item ${active ? 'active' : ''}`} onClick={onClick}><span className="nav-icon">{icon}</span>{label}{active && <span className="active-dot" />}</button>
}

function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="page-heading">
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="muted">{description}</p></div>
      {action}
    </div>
  )
}

function DashboardPage({ data, onTask, date }) {
  return (
    <>
      <PageHeading eyebrow="OVERVIEW" title="Your dashboard" description="A clear view of your work, all in one place." action={<span className="date-chip">{date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>} />
      <div className="stat-grid">
        <StatCard label="Total projects" value={data?.project_count ?? '—'} icon="▧" tint="peach" detail="In your workspace" />
        <StatCard label="Open tasks" value={data?.open_count ?? '—'} icon="◷" tint="blue" detail="Ready for progress" />
        <StatCard label="Completed" value={data?.completed_count ?? '—'} icon="✓" tint="green" detail="Nice work so far" />
        <StatCard label="All tasks" value={data?.task_count ?? '—'} icon="☷" tint="violet" detail="Across your projects" />
      </div>
      <section className="panel">
        <div className="panel-heading"><div><h2>Recent tasks</h2><p className="muted">The latest work in your workspace</p></div><span className="soft-badge">{data?.tasks?.length ?? 0} items</span></div>
        <TaskTable tasks={data?.tasks || []} onTask={onTask} />
      </section>
      <div className="welcome-strip"><span className="welcome-icon">✳</span><div><strong>Make progress, one task at a time.</strong><p>Keep projects moving by updating task status and logging your work.</p></div></div>
    </>
  )
}

function StatCard({ label, value, icon, tint, detail }) {
  return <article className="stat-card"><div className={`stat-icon ${tint}`}>{icon}</div><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong><span className="stat-detail">{detail}</span></article>
}

function ProjectsPage({ data, token, notify, onSubmit, canManage }) {
  const [formOpen, setFormOpen] = useState(false)
  const [teammates, setTeammates] = useState([])
  useEffect(() => {
    if (canManage) request('/project-teammates', { token }).then(setTeammates).catch((error) => notify(error.message))
  }, [canManage, token, notify])

  function createProject(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const values = Object.fromEntries(formData)
    values.member_ids = formData.getAll('member_ids').map(Number)
    onSubmit(values).then((ok) => ok && setFormOpen(false))
  }

  return (
    <>
      <PageHeading eyebrow="DELIVERY" title="Projects" description="Organize your work and keep teams moving." action={canManage && <button className="button button-primary" onClick={() => setFormOpen(!formOpen)}>＋ New project</button>} />
      {formOpen && <form className="panel project-form" onSubmit={createProject}>
        <label>Project name<input name="name" required minLength="2" placeholder="e.g. Website refresh" /></label>
        <label>Description<input name="description" placeholder="What are we working on?" /></label>
        <label>Start date<input type="date" name="start_date" required /></label>
        <label>Target date<input type="date" name="target_date" required /></label>
        <label>Status<select name="status" defaultValue="Active"><option>Planned</option><option>Active</option><option>On hold</option><option>Completed</option></select></label>
        <div className="wide-field"><span className="field-label">Invite teammates</span><div className="member-picker">
          {teammates.length ? teammates.map((teammate) => <label className="checkbox-line" key={teammate.id}><input type="checkbox" name="member_ids" value={teammate.id} />{teammate.username}</label>) : <span className="muted">No active teammates available.</span>}
        </div></div>
        <div className="form-actions"><button className="button button-primary">Create project</button></div>
      </form>}
      <div className="project-grid">
        {(data || []).map((project) => <article className="project-card" key={project.id}>
          <div className="project-card-top"><span className="project-symbol">▧</span><StatusBadge status={project.status || 'Active'} /></div>
          <h2>{project.name}</h2><p className="muted">{project.description || 'No description provided.'}</p>
          <div className="project-dates"><span><strong>Start</strong>{project.start_date ? new Date(`${project.start_date}T00:00:00`).toLocaleDateString() : '—'}</span><span><strong>Target</strong>{project.target_date ? new Date(`${project.target_date}T00:00:00`).toLocaleDateString() : '—'}</span></div>
          <div className="project-meta"><span className="avatar small-avatar">{(project.owner || 'U').slice(0, 1).toUpperCase()}</span><span>{project.owner || 'You'}</span><span className="meta-date">{(project.members || []).length ? `${project.members.length} teammate${project.members.length === 1 ? '' : 's'}` : new Date(project.created_at).toLocaleDateString()}</span></div>
        </article>)}
      </div>
      {data?.length === 0 && <EmptyState title="No projects yet" detail="Create a project to give your tasks a home." />}
    </>
  )
}

function TasksPage({ data, token, user, canManage, onTask, onRefresh, notify }) {
  const [projects, setProjects] = useState([])
  const [people, setPeople] = useState([])
  const [formOpen, setFormOpen] = useState(false)
  useEffect(() => {
    request('/projects', { token }).then(setProjects).catch((error) => notify(error.message))
    if (user.is_admin) request('/users', { token }).then(setPeople).catch((error) => notify(error.message))
  }, [token, user.is_admin, notify])
  async function createTask(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    values.project_id = Number(values.project_id)
    values.responsibility_id = Number(values.responsibility_id)
    values.estimated_hours = Number(values.estimated_hours)
    try {
      await request('/tasks', { token, method: 'POST', body: JSON.stringify(values) })
      notify('Task created.')
      setFormOpen(false)
      onRefresh()
    } catch (error) {
      notify(error.message)
    }
  }
  return (
    <>
      <PageHeading eyebrow="DELIVERY" title="Tasks" description="Plan the next steps and track time spent." action={canManage && <button className="button button-primary" onClick={() => setFormOpen(!formOpen)}>＋ New task</button>} />
      {formOpen && <form className="panel task-form" onSubmit={createTask}>
        <label className="wide-field">Task name<input name="name" required minLength="2" placeholder="What needs to get done?" /></label>
        <label>Project<select name="project_id" required defaultValue=""><option value="" disabled>Select a project</option>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Responsibility<select name="responsibility_id" defaultValue={user.id}>{user.is_admin ? people.map((person) => <option key={person.id} value={person.id}>{person.username}</option>) : <option value={user.id}>{user.username}</option>}</select></label>
        <label>Start date<input type="date" name="start_date" required /></label><label>End date<input type="date" name="end_date" required /></label>
        <label>Estimated hours<input type="number" name="estimated_hours" min="0" step="0.25" defaultValue="1" required /></label>
        <label>Status<select name="status" defaultValue="To do"><option>To do</option><option>In progress</option><option>In review</option><option>Done</option></select></label>
        <div className="form-actions"><button className="button button-primary">Create task</button></div>
      </form>}
      <section className="panel"><div className="panel-heading"><div><h2>Task board</h2><p className="muted">Your assigned work and upcoming deadlines</p></div><span className="soft-badge">{data?.length ?? 0} tasks</span></div><TaskTable tasks={data || []} onTask={onTask} /></section>
      {data?.length === 0 && <EmptyState title="Nothing on your task list" detail="New tasks will appear here when you're assigned." />}
    </>
  )
}

function TaskTable({ tasks, onTask }) {
  if (!tasks.length) return <div className="table-empty">Tasks will show here when they are created.</div>
  return <div className="table-scroll"><table><thead><tr><th>TASK</th><th>RESPONSIBILITY</th><th>DUE DATE</th><th>ESTIMATE</th><th>STATUS</th><th /></tr></thead><tbody>
    {tasks.map((task) => <tr key={task.id}><td><button className="task-link" onClick={() => onTask(task)}>{task.name}</button><small className="table-subtitle">Task #{task.id}</small></td><td><span className="person-cell"><span className="avatar tiny-avatar">{(task.responsibility_username || '?').slice(0, 1).toUpperCase()}</span>{task.responsibility_username}</span></td><td>{new Date(`${task.end_date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</td><td>{task.estimated_hours}h</td><td><StatusBadge status={task.status} /></td><td><button className="icon-button" title="View task details" onClick={() => onTask(task)}>↗</button></td></tr>)}
  </tbody></table></div>
}

function StatusBadge({ status }) {
  const key = status.toLowerCase().replaceAll(' ', '-')
  return <span className={`status-badge status-${key}`}>{status}</span>
}

function ReportsPage({ data }) {
  return (
    <>
      <PageHeading eyebrow="INSIGHTS" title="Reports" description="A snapshot of delivery and tracked time." />
      <div className="stat-grid report-stats"><StatCard label="Total tasks" value={data?.total_tasks ?? '—'} icon="☷" tint="blue" detail="Visible to your account" /><StatCard label="Completed" value={data?.completed_tasks ?? '—'} icon="✓" tint="green" detail="Marked as done" /><StatCard label="Estimated time" value={`${data?.estimated_hours ?? '—'}h`} icon="◷" tint="peach" detail="Planned task effort" /><StatCard label="Time logged" value={`${data?.logged_hours ?? '—'}h`} icon="◴" tint="violet" detail="Recorded by the team" /></div>
      <section className="panel"><div className="panel-heading"><div><h2>Tasks by status</h2><p className="muted">Current distribution of assigned tasks</p></div></div>{data?.by_status?.length ? <div className="status-report">{data.by_status.map((item) => <div className="status-row" key={item.status}><span>{item.status}</span><div className="bar-track"><span style={{ width: `${data.total_tasks ? Math.max(5, (item.count / data.total_tasks) * 100) : 0}%` }} /></div><strong>{item.count}</strong></div>)}</div> : <EmptyState title="No report data yet" detail="Task activity will appear here." />}</section>
    </>
  )
}

function UsersPage({ data, token, onRefresh, notify }) {
  const [roles, setRoles] = useState([])
  const [selectedRole, setSelectedRole] = useState('')
  const [editing, setEditing] = useState(null)
  useEffect(() => {
    request('/roles', { token }).then((items) => {
      setRoles(items)
      setSelectedRole((current) => current || String(items.find((role) => role.name === 'User')?.id ?? items[0]?.id ?? ''))
    }).catch((error) => notify(error.message))
  }, [token, notify])
  async function createUser(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    values.role_id = Number(values.role_id)
    try {
      await request('/users', { token, method: 'POST', body: JSON.stringify(values) })
      notify('User onboarded.')
      form.reset()
      onRefresh()
    } catch (error) { notify(error.message) }
  }
  async function saveUser(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    if (!values.password) delete values.password
    values.role_id = Number(values.role_id)
    values.active = new FormData(event.currentTarget).has('active')
    try {
      await request(`/users/${editing.id}`, { token, method: 'PATCH', body: JSON.stringify(values) })
      notify('User updated.')
      setEditing(null)
      onRefresh()
    } catch (error) { notify(error.message) }
  }
  return (
    <>
      <PageHeading eyebrow="ADMINISTRATION" title="User onboarding" description="Invite teammates and manage workspace access." />
      <form className="panel user-create-form" onSubmit={createUser}><div className="panel-heading"><div><h2>Onboard a user</h2><p className="muted">Create login credentials and assign a role.</p></div><span className="soft-badge">ADMIN ONLY</span></div><div className="form-grid"><label>Email<input name="email" type="email" required placeholder="name@company.com" /></label><label>Username<input name="username" required minLength="2" placeholder="username" /></label><label>Temporary password<input name="password" type="password" required minLength="8" placeholder="At least 8 characters" /></label><label>Role<select name="role_id" required value={selectedRole} onChange={(event) => setSelectedRole(event.target.value)}>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label></div><button className="button button-primary">Create account</button></form>
      <section className="panel"><div className="panel-heading"><div><h2>People</h2><p className="muted">All user accounts in this workspace</p></div><span className="soft-badge">{data?.length ?? 0} members</span></div><div className="table-scroll"><table><thead><tr><th>USER</th><th>ROLE</th><th>STATUS</th><th>JOINED</th><th /></tr></thead><tbody>{(data || []).map((person) => <tr key={person.id}><td><strong>{person.username}</strong><small className="table-subtitle">{person.email}</small></td><td>{person.role}</td><td><StatusBadge status={person.active ? 'Active' : 'Inactive'} /></td><td>{new Date(person.created_at).toLocaleDateString()}</td><td><button className="text-button" onClick={() => setEditing(person)}>Edit</button></td></tr>)}</tbody></table></div></section>
      {editing && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditing(null) }}><form className="dialog edit-dialog" onSubmit={saveUser}><div className="panel-heading"><div><h2>Edit {editing.username}</h2><p className="muted">Change credentials, account state, or role.</p></div><button type="button" className="icon-button" onClick={() => setEditing(null)}>×</button></div><label>Email<input name="email" type="email" defaultValue={editing.email} required /></label><label>Username<input name="username" defaultValue={editing.username} required minLength="2" /></label><label>New password <span className="muted">(leave blank to keep current)</span><input name="password" type="password" minLength="8" /></label><label>Role<select name="role_id" defaultValue={editing.role_id}>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label><label className="checkbox-line"><input name="active" type="checkbox" value="true" defaultChecked={editing.active} /> Account active</label><div className="form-actions"><button type="button" className="button button-quiet" onClick={() => setEditing(null)}>Cancel</button><button className="button button-primary">Save changes</button></div></form></div>}
    </>
  )
}

function RolesPage({ data, token, onRefresh, notify }) {
  const [creating, setCreating] = useState(false)
  const permissions = data?.permissions || []
  async function saveRole(event, role) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const permission_keys = formData.getAll('permission_keys')
    const name = formData.get('name') || role.name
    const path = role.id ? `/roles/${role.id}/permissions` : '/roles'
    const method = role.id ? 'PUT' : 'POST'
    try {
      await request(path, { token, method, body: JSON.stringify({ name, permission_keys }) })
      notify(role.id ? 'Role permissions updated.' : 'Role created.')
      setCreating(false)
      onRefresh()
    } catch (error) { notify(error.message) }
  }
  return (
    <>
      <PageHeading eyebrow="ADMINISTRATION" title="Roles & permissions" description="Control which menus and actions each role can access." action={<button className="button button-primary" onClick={() => setCreating(!creating)}>＋ New role</button>} />
      {creating && <form className="panel role-card" onSubmit={(event) => saveRole(event, {})}><label>Role name<input name="name" required minLength="2" placeholder="e.g. Project lead" /></label><PermissionChecks permissions={permissions} /><div className="form-actions"><button className="button button-primary">Create role</button></div></form>}
      <div className="role-grid">{(data?.roles || []).map((role) => <form className="panel role-card" key={role.id} onSubmit={(event) => saveRole(event, role)}><div className="role-title"><div><h2>{role.name}</h2><p className="muted">{role.is_admin ? 'Full workspace access' : `${role.permission_keys.length} permissions enabled`}</p></div>{role.is_admin && <span className="soft-badge">SYSTEM ROLE</span>}</div><PermissionChecks permissions={permissions} selected={role.permission_keys} disabled={role.is_admin} /><button className="button button-quiet" disabled={role.is_admin}>Save permissions</button></form>)}</div>
    </>
  )
}

function PermissionChecks({ permissions, selected = [], disabled = false }) {
  return <div className="permission-list">{permissions.map((permission) => <label className="checkbox-line" key={permission.key}><input type="checkbox" name="permission_keys" value={permission.key} defaultChecked={selected.includes(permission.key)} disabled={disabled} />{permissionLabels[permission.key] || permission.label}</label>)}</div>
}

function SettingsPage({ data, onSubmit }) {
  const [key, setKey] = useState('')
  const [value, setValue] = useState('')
  return (
    <>
      <PageHeading eyebrow="ADMINISTRATION" title="System settings" description="Store workspace-level configuration values." />
      <form className="panel settings-form" onSubmit={(event) => { event.preventDefault(); onSubmit({ key, value }) }}><div className="panel-heading"><div><h2>Add or update a setting</h2><p className="muted">Values are stored as text and are visible to administrators.</p></div></div><label>Setting key<input value={key} onChange={(event) => setKey(event.target.value)} required pattern="[a-zA-Z0-9._-]+" placeholder="workspace.timezone" /></label><label>Value<textarea value={value} onChange={(event) => setValue(event.target.value)} required rows="3" placeholder="Enter a value" /></label><button className="button button-primary">Save setting</button></form>
      <section className="panel"><div className="panel-heading"><div><h2>Saved settings</h2><p className="muted">Configuration currently in use</p></div></div><div className="settings-list">{(data || []).map((item) => <button className="setting-row" key={item.key} onClick={() => { setKey(item.key); setValue(item.value) }}><strong>{item.key}</strong><span>{item.value}</span><small>Edit</small></button>)}{data?.length === 0 && <div className="table-empty">No settings have been added.</div>}</div></section>
    </>
  )
}

function AuditPage({ data }) {
  return <><PageHeading eyebrow="ADMINISTRATION" title="Audit logs" description="A timeline of important workspace changes." /><section className="panel"><div className="panel-heading"><div><h2>Recent activity</h2><p className="muted">Actions are recorded automatically.</p></div><span className="soft-badge">{data?.length ?? 0} events</span></div><div className="table-scroll"><table><thead><tr><th>ACTOR</th><th>ACTION</th><th>RECORD</th><th>DATE</th></tr></thead><tbody>{(data || []).map((log) => <tr key={log.id}><td>{log.actor}</td><td><span className="event-label">{log.action.replaceAll('_', ' ')}</span></td><td>{log.entity} {log.entity_id && `#${log.entity_id}`}</td><td>{new Date(log.created_at).toLocaleString()}</td></tr>)}</tbody></table></div>{data?.length === 0 && <div className="table-empty">No audit activity yet.</div>}</section></>
}

function ProfilePage({ data, onSubmit }) {
  return <><PageHeading eyebrow="YOUR ACCOUNT" title="Profile" description="Update your personal details and sign-in credentials." /><form className="panel profile-form" onSubmit={(event) => { event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget)); if (!values.password) delete values.password; onSubmit(values) }}><div className="profile-hero"><span className="avatar profile-avatar">{(data?.username || 'U').slice(0, 1).toUpperCase()}</span><div><h2>{data?.username || 'Your profile'}</h2><p className="muted">{data?.role} account</p></div></div><label>Email<input name="email" type="email" defaultValue={data?.email || ''} required /></label><label>Username<input name="username" defaultValue={data?.username || ''} minLength="2" required /></label><label>New password <span className="muted">(leave blank to keep current)</span><input name="password" type="password" minLength="8" autoComplete="new-password" /></label><div className="form-actions"><button className="button button-primary">Save profile</button></div></form></>
}

function TaskDetails({ taskData, token, onClose, onRefresh, notify }) {
  async function addItem(event, path, transform, message) {
    event.preventDefault()
    const form = event.currentTarget
    const values = transform(Object.fromEntries(new FormData(form)))
    try {
      await request(path, { token, method: 'POST', body: JSON.stringify(values) })
      form.reset()
      notify(message)
      onRefresh()
    } catch (error) { notify(error.message) }
  }
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="dialog task-dialog">
        <div className="dialog-header"><div><p className="eyebrow">TASK DETAILS</p><h2>{taskData?.task.name || 'Loading task…'}</h2></div><button className="icon-button close-button" onClick={onClose}>×</button></div>
        {!taskData ? <div className="empty-state">Loading task activity…</div> : <>
          <div className="task-facts"><div><span>STATUS</span><StatusBadge status={taskData.task.status} /></div><div><span>RESPONSIBILITY</span><strong>{taskData.task.responsibility_username}</strong></div><div><span>ESTIMATE</span><strong>{taskData.task.estimated_hours} hours</strong></div><div><span>DUE DATE</span><strong>{new Date(`${taskData.task.end_date}T00:00:00`).toLocaleDateString()}</strong></div></div>
          <div className="task-detail-columns"><div className="detail-column"><section className="detail-section"><h3>Comments <span>{taskData.comments.length}</span></h3><div className="activity-list">{taskData.comments.map((item) => <div className="activity-item" key={item.id}><span className="avatar tiny-avatar">{item.username.slice(0, 1).toUpperCase()}</span><div><strong>{item.username}</strong><p>{item.content}</p><small>{new Date(item.created_at).toLocaleString()}</small></div></div>)}{taskData.comments.length === 0 && <p className="muted">No comments yet.</p>}</div><form className="activity-form" onSubmit={(event) => addItem(event, `/tasks/${taskData.task.id}/comments`, (values) => values, 'Comment added.')}><input name="content" required placeholder="Add a comment…" /><button className="button button-primary">Send</button></form></section>
          <section className="detail-section"><h3>Time log <span>{taskData.logs.reduce((total, item) => total + item.hours, 0).toFixed(1)}h</span></h3><div className="activity-list">{taskData.logs.map((item) => <div className="log-row" key={item.id}><div><strong>{item.hours}h</strong><span>{item.note || 'Work logged'}</span></div><small>{item.username} · {new Date(item.logged_at).toLocaleDateString()}</small></div>)}{taskData.logs.length === 0 && <p className="muted">No time logged yet.</p>}</div><form className="time-form" onSubmit={(event) => addItem(event, `/tasks/${taskData.task.id}/time-logs`, (values) => ({ hours: Number(values.hours), note: values.note }), 'Time logged.')}><input name="hours" type="number" min="0.25" max="24" step="0.25" required placeholder="Hours" /><input name="note" placeholder="What did you work on?" /><button className="button button-quiet">Log time</button></form></section></div>
          <aside className="history-column"><h3>History</h3><div className="history-list">{taskData.history.map((item) => <div className="history-item" key={item.id}><span className="history-dot" /><div><strong>{item.action}</strong><p>{item.details}</p><small>{item.actor} · {new Date(item.created_at).toLocaleString()}</small></div></div>)}{taskData.history.length === 0 && <p className="muted">No history yet.</p>}</div></aside></div>
        </>}
      </section>
    </div>
  )
}

function EmptyState({ title, detail }) {
  return <div className="empty-state"><span className="empty-symbol">⌁</span><strong>{title}</strong><p>{detail}</p></div>
}

export default App
