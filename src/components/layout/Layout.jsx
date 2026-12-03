import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Activity, Bell, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Command, LayoutDashboard, LogOut, Menu, Search, Settings, Users, X, BriefcaseBusiness, CheckSquare, NotebookPen, BarChart3 } from 'lucide-react'
import { useAppData } from '../../hooks/AppDataContext'
import { useAuth } from '../../auth/AuthContext'
import { Avatar } from '../common/UI'

const mainNav = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Workspaces', to: '/workspaces', icon: BriefcaseBusiness },
  { label: 'Bookings', to: '/bookings', icon: CalendarDays },
]
const projectNav = [
  { label: 'Projects', to: '/projects', icon: Command },
  { label: 'My tasks', to: '/tasks', icon: CheckSquare },
  { label: 'Meeting notes', to: '/notes', icon: NotebookPen },
]
const manageNav = [
  { label: 'Analytics', to: '/analytics', icon: BarChart3 },
  { label: 'Team members', to: '/team', icon: Users },
  { label: 'Settings', to: '/settings', icon: Settings },
]

function NavigationGroup({ items, collapsed, onNavigate }) {
  return <div className="space-y-1">{items.map(({ label, to, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} title={collapsed ? label : undefined} onClick={onNavigate} className={({ isActive }) => `nav-link flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 ${isActive ? 'nav-link-active bg-indigo-50 text-indigo-700 hover:bg-indigo-50 hover:text-indigo-700' : ''} ${collapsed ? 'justify-center px-2' : ''}`}><Icon size={17} strokeWidth={1.8} /><span className={collapsed ? 'sr-only' : 'truncate'}>{label}</span>{label === 'My tasks' && !collapsed && <span className="ml-auto rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">4</span>}</NavLink>)}</div>
}

function Sidebar({ collapsed, setCollapsed, mobileOpen, setMobileOpen }) {
  return (
    <>
      {mobileOpen && <button aria-label="Close menu overlay" className="fixed inset-0 z-40 bg-slate-950/30 lg:hidden" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col border-r border-[#e9edf2] bg-white transition-all duration-200 lg:static lg:z-auto ${collapsed ? 'lg:w-[76px]' : 'lg:w-[248px]'} ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className={`flex h-[76px] items-center border-b border-[#eff1f4] px-5 ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
          <div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-200"><Activity size={19} strokeWidth={2.2} /></div><div className={collapsed ? 'lg:hidden' : ''}><p className="text-[15px] font-bold tracking-tight text-slate-900">orbit<span className="text-indigo-600">.</span></p><p className="mt-0.5 text-[10px] text-slate-400">WORK, TOGETHER</p></div></div>
          <button className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={17} /></button>
        </div>
        <div className="scrollbar-hidden flex-1 space-y-7 overflow-y-auto px-3 py-6">
          <div><p className={`mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-400 ${collapsed ? 'lg:sr-only' : ''}`}>Workspace</p><NavigationGroup items={mainNav} collapsed={collapsed} onNavigate={() => setMobileOpen(false)} /></div>
          <div><p className={`mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-400 ${collapsed ? 'lg:sr-only' : ''}`}>Projects</p><NavigationGroup items={projectNav} collapsed={collapsed} onNavigate={() => setMobileOpen(false)} /></div>
          <div><p className={`mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-400 ${collapsed ? 'lg:sr-only' : ''}`}>Manage</p><NavigationGroup items={manageNav} collapsed={collapsed} onNavigate={() => setMobileOpen(false)} /></div>
        </div>
        <div className="border-t border-[#eff1f4] p-3"><div className={`rounded-xl bg-slate-50 p-3 ${collapsed ? 'lg:hidden' : ''}`}><div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-slate-700">Your workspace</span><span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500">Free</span></div><div className="h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full w-[68%] rounded-full bg-indigo-500" /></div><p className="mt-2 text-[10px] text-slate-500">6 of 10 seats used</p></div><button onClick={() => setCollapsed(!collapsed)} className="mt-2 hidden h-9 w-full items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 lg:flex" title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}</button></div>
      </aside>
    </>
  )
}

export default function Layout() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menu, setMenu] = useState('')
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const { members, projects, tasks, bookings, loading, error, setError, notice, refresh } = useAppData()
  const { signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const member = members[0]
  const searchItems = [
    ...projects.map((item) => ({ label: item.name, type: 'Project', to: '/projects' })),
    ...tasks.map((item) => ({ label: item.title, type: 'Task', to: '/tasks' })),
    ...bookings.map((item) => ({ label: `${item.type} booking`, type: 'Booking', to: '/bookings' })),
  ].filter((item) => query && item.label.toLowerCase().includes(query.toLowerCase())).slice(0, 5)

  const closeMenus = () => { setMenu(''); setSearchOpen(false) }
  return (
    <div className="app-shell flex min-h-screen bg-[#f7f8fa] text-slate-800">
      <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />
      <div className="min-w-0 flex-1">
        <header className="topbar sticky top-0 z-30 flex h-[76px] items-center justify-between border-b border-[#e9edf2] bg-white/95 px-4 backdrop-blur sm:px-7">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden" aria-label="Open navigation"><Menu size={19} /></button>
            <div className="relative w-full max-w-[390px]">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={query} onChange={(event) => { setQuery(event.target.value); setSearchOpen(true) }} onFocus={() => setSearchOpen(true)} onKeyDown={(event) => { if (event.key === 'Escape') { setSearchOpen(false); setQuery('') } }} placeholder="Search anything..." className="input h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-14 text-sm outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-50" />
              <kbd className="absolute right-3 top-1/2 -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-400">⌘ K</kbd>
              {searchOpen && query && <div className="panel absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">{searchItems.length ? searchItems.map((item, index) => <button key={`${item.type}-${index}`} onClick={() => { navigate(item.to); closeMenus(); setQuery('') }} className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left hover:bg-slate-50"><span className="truncate text-sm text-slate-700">{item.label}</span><span className="ml-3 text-[10px] text-slate-400">{item.type}</span></button>) : <p className="px-3 py-4 text-center text-xs text-slate-400">No matches found</p>}</div>}
            </div>
          </div>
          <div className="ml-4 flex shrink-0 items-center gap-1 sm:gap-2">
            <div className="relative"><button onClick={() => setMenu(menu === 'help' ? '' : 'help')} className="rounded-xl p-2.5 text-slate-500 transition hover:bg-slate-100" aria-label="Help"><CircleHelp size={18} /></button>{menu === 'help' && <div className="panel absolute right-0 top-12 z-50 w-64 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"><p className="text-sm font-semibold text-slate-800">How can we help?</p><p className="mt-1 text-xs leading-5 text-slate-500">Explore the workspace and project tools from the navigation. Your data is saved locally in this demo.</p><button onClick={() => { navigate('/settings'); closeMenus() }} className="mt-3 text-xs font-medium text-indigo-600">Go to settings →</button></div>}</div>
            <div className="relative"><button onClick={() => setMenu(menu === 'notifications' ? '' : 'notifications')} className="relative rounded-xl p-2.5 text-slate-500 transition hover:bg-slate-100" aria-label="Notifications"><Bell size={18} /><span className="absolute right-2 top-2 h-2 w-2 rounded-full border-2 border-white bg-indigo-500" /></button>{menu === 'notifications' && <div className="panel absolute right-0 top-12 z-50 w-[300px] rounded-xl border border-slate-200 bg-white p-4 shadow-xl"><div className="flex items-center justify-between"><p className="text-sm font-semibold text-slate-800">Notifications</p><span className="text-[10px] text-indigo-600">2 new</span></div><div className="mt-3 space-y-3"><div className="flex gap-3"><span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-indigo-500" /><p className="text-xs leading-5 text-slate-600"><b className="text-slate-800">Phoenix</b> updated the mobile app project <span className="block text-[10px] text-slate-400">10 minutes ago</span></p></div><div className="flex gap-3"><span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-indigo-500" /><p className="text-xs leading-5 text-slate-600">Your booking at <b className="text-slate-800">The Foundry</b> is coming up <span className="block text-[10px] text-slate-400">Yesterday</span></p></div></div><button onClick={() => { navigate('/bookings'); closeMenus() }} className="mt-3 w-full rounded-lg bg-slate-50 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100">View bookings</button></div>}</div>
            <span className="mx-1 hidden h-7 w-px bg-slate-200 sm:block" />
            <div className="relative"><button onClick={() => setMenu(menu === 'profile' ? '' : 'profile')} className="flex items-center gap-2 rounded-xl p-1.5 transition hover:bg-slate-50"><Avatar member={member} /><span className="hidden text-left sm:block"><span className="block text-xs font-semibold text-slate-800">{member?.name}</span><span className="block text-[10px] text-slate-400">{member?.role || 'Team member'}</span></span><ChevronDown size={14} className="hidden text-slate-400 sm:block" /></button>{menu === 'profile' && <div className="panel absolute right-0 top-12 z-50 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"><button onClick={() => { navigate('/settings'); closeMenus() }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-slate-600 hover:bg-slate-50"><Settings size={14} /> Account settings</button><button onClick={() => { signOut(); closeMenus() }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-slate-600 hover:bg-slate-50"><LogOut size={14} /> Sign out</button></div>}</div>
          </div>
        </header>
        {searchOpen && <button aria-label="Close search" className="fixed inset-0 z-20 cursor-default" onClick={() => setSearchOpen(false)} />}
        <main className="relative z-10 mx-auto w-full max-w-[1600px] px-4 py-7 sm:px-7 lg:px-9 lg:py-9" key={location.pathname}>
          {loading && <div role="status" className="mb-4 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-xs text-indigo-700">Syncing your workspace data…</div>}
          {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"><span>{error}</span><div className="flex items-center gap-2"><button onClick={() => refresh().catch(() => {})} className="font-semibold underline underline-offset-2">Try again</button><button onClick={() => setError('')} aria-label="Dismiss error" className="rounded px-1 text-base leading-none">×</button></div></div>}
          {notice && <div role="status" className="mb-4 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs text-emerald-700">{notice}</div>}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
