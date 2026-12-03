import { useMemo, useState } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, CheckSquare, Clock3, FolderKanban, MapPin, MoreHorizontal, Plus, TrendingUp } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Avatar, AvatarStack, Badge, Button, PageHeader, Panel, ProgressBar, SectionHeading } from '../components/common/UI'
import BookingForm from '../components/bookings/BookingForm'
import { useAppData } from '../hooks/AppDataContext'

const pieColors = ['#4968e8', '#8b9cf2', '#dce3fb']
const formatDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const timeAgo = (date) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000))
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  return `${Math.floor(hours / 24)} days ago`
}

export default function DashboardPage() {
  const { projects, tasks, bookings, notes, analytics, currentUser, createBooking, workspaces, members } = useAppData()
  const [quickCreate, setQuickCreate] = useState(false)
  const [bookingOpen, setBookingOpen] = useState(false)
  const navigate = useNavigate()
  const upcoming = useMemo(() => bookings.filter((item) => item.date >= new Date().toISOString().slice(0, 10) && item.status !== 'Cancelled').sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3), [bookings])
  const completionData = projects.map((project) => ({ week: project.name, completed: project.progress }))
  const activity = [
    ...tasks.map((task) => ({ id: task.id, userId: task.updatedBy || task.assignee, action: task.status === 'Completed' ? 'completed a task in' : 'updated a task in', target: projects.find((project) => project.id === task.projectId)?.name, date: task.updatedAt })),
    ...notes.map((note) => ({ id: note.id, userId: note.ownerId, action: 'added meeting notes to', target: projects.find((project) => project.id === note.projectId)?.name, date: note.updatedAt })),
  ].filter((item) => item.target && item.date).sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 3)
  const comingTasks = tasks.filter((task) => task.status !== 'Completed' && task.dueDate >= new Date().toISOString().slice(0, 10)).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 3)
  const statuses = ['To Do', 'In Progress', 'Completed'].map((status) => ({ name: status, value: tasks.filter((task) => task.status === status).length }))
  const pendingCount = tasks.filter((task) => task.status !== 'Completed').length
  const stats = [
    { title: 'Total projects', value: projects.length, change: 'Live project data', icon: FolderKanban, color: 'bg-indigo-50 text-indigo-600', trend: 'up' },
    { title: 'Active projects', value: analytics?.activeProjects ?? projects.filter((project) => project.status !== 'Planning' && project.status !== 'Completed').length, change: 'Across your team', icon: TrendingUp, color: 'bg-emerald-50 text-emerald-600', trend: 'up' },
    { title: 'Upcoming bookings', value: upcoming.length, change: upcoming[0] ? `Next: ${formatDate(upcoming[0].date)}` : 'No upcoming bookings', icon: CalendarDays, color: 'bg-amber-50 text-amber-600', trend: 'neutral' },
    { title: 'Pending tasks', value: analytics?.pendingTasks ?? pendingCount, change: `${analytics?.overdueTasks ?? 0} overdue`, icon: CheckSquare, color: 'bg-violet-50 text-violet-600', trend: 'down' },
  ]

  return (
    <>
      <PageHeader eyebrow={new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} title={`Good morning, ${currentUser?.name?.split(' ')[0] || 'there'} 👋`} description="Here’s what’s happening across your workspace today." action={<div className="relative"><Button onClick={() => setQuickCreate(!quickCreate)}><Plus size={16} /> Quick create</Button>{quickCreate && <div className="panel absolute right-0 top-12 z-30 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"><button onClick={() => { setQuickCreate(false); navigate('/projects') }} className="w-full rounded-lg px-3 py-2.5 text-left text-xs text-slate-600 hover:bg-slate-50">Create a project</button><button onClick={() => { setQuickCreate(false); navigate('/tasks') }} className="w-full rounded-lg px-3 py-2.5 text-left text-xs text-slate-600 hover:bg-slate-50">Add a task</button><button onClick={() => { setQuickCreate(false); setBookingOpen(true) }} className="w-full rounded-lg px-3 py-2.5 text-left text-xs text-slate-600 hover:bg-slate-50">Book a workspace</button></div>}</div>} />
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ title, value, change, icon: Icon, color, trend }) => <Panel key={title} className="p-5"><div className="flex items-start justify-between"><div className={`flex h-10 w-10 items-center justify-center rounded-xl ${color}`}><Icon size={18} /></div><button className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-50 hover:text-slate-500" aria-label={`More ${title} options`}><MoreHorizontal size={17} /></button></div><div className="mt-4 flex items-end justify-between"><div><p className="text-sm text-slate-500">{title}</p><p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{value}</p></div><span className={`mb-1 inline-flex items-center gap-1 text-[11px] ${trend === 'down' ? 'text-amber-600' : 'text-emerald-600'}`}>{trend === 'down' ? <ArrowDownRight size={13} /> : <ArrowUpRight size={13} />}{change}</span></div></Panel>)}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.65fr_1fr]">
        <Panel className="p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-sm font-semibold text-slate-800">Project completion</h2><p className="mt-1 text-xs text-slate-400">Completion progress across your projects</p></div><Link to="/analytics" className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:text-indigo-600">View analytics</Link></div>
          <div className="mb-2 flex items-baseline gap-2"><span className="text-3xl font-semibold tracking-tight text-slate-900">{analytics?.completionPercentage ?? 0}%</span><span className="text-xs text-slate-400">across active tasks</span></div>
          <div className="h-[220px] w-full"><ResponsiveContainer width="100%" height="100%"><AreaChart data={completionData} margin={{ top: 10, right: 6, bottom: 0, left: -20 }}><defs><linearGradient id="completionFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#647cf0" stopOpacity={0.2} /><stop offset="95%" stopColor="#647cf0" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#f0f2f6" vertical={false} /><XAxis dataKey="week" axisLine={false} tickLine={false} tick={{ fill: '#9aa3b2', fontSize: 11 }} dy={10} /><YAxis axisLine={false} tickLine={false} tick={{ fill: '#9aa3b2', fontSize: 11 }} tickFormatter={(value) => `${value}%`} /><Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e8ebf0', fontSize: 12 }} formatter={(value) => [`${value}%`, 'Completed']} /><Area type="monotone" dataKey="completed" stroke="#6078ec" strokeWidth={2.5} fill="url(#completionFill)" /></AreaChart></ResponsiveContainer></div>
        </Panel>

        <Panel className="p-5 sm:p-6">
          <div className="mb-2"><h2 className="text-sm font-semibold text-slate-800">Task status</h2><p className="mt-1 text-xs text-slate-400">A snapshot of work across all projects</p></div>
          <div className="relative mx-auto h-[205px] max-w-[230px]"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={statuses} dataKey="value" nameKey="name" innerRadius={66} outerRadius={92} paddingAngle={4} stroke="none">{statuses.map((entry, index) => <Cell key={entry.name} fill={pieColors[index]} />)}</Pie><Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e8ebf0', fontSize: 12 }} /></PieChart></ResponsiveContainer><div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-2xl font-semibold text-slate-900">{tasks.length}</span><span className="text-[11px] text-slate-400">total tasks</span></div></div>
          <div className="mt-1 space-y-3">{statuses.map((item, index) => <div key={item.name} className="flex items-center justify-between text-xs"><span className="flex items-center gap-2 text-slate-500"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: pieColors[index] }} />{item.name}</span><span className="font-semibold text-slate-700">{item.value}</span></div>)}</div>
        </Panel>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Panel className="xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="text-sm font-semibold text-slate-800">Projects in motion</h2><p className="mt-1 text-xs text-slate-400">A little progress goes a long way</p></div><Link to="/projects" className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700">All projects <ArrowRight size={14} /></Link></div>
          <div className="divide-y divide-slate-100">{projects.slice(0, 3).map((project) => <div key={project.id} className="flex flex-wrap items-center gap-4 px-5 py-4"><div className={`h-9 w-1 rounded-full ${project.color}`} /><div className="min-w-[155px] flex-1"><div className="flex items-center gap-2"><p className="text-sm font-medium text-slate-800">{project.name}</p><Badge tone={project.status === 'At risk' ? 'amber' : project.status === 'Planning' ? 'purple' : 'green'}>{project.status}</Badge></div><p className="mt-1 text-xs text-slate-400">Due {formatDate(project.deadline)}</p></div><div className="w-full max-w-[150px] sm:w-36"><div className="mb-1.5 flex justify-between text-[10px] text-slate-400"><span>Progress</span><span>{project.progress}%</span></div><ProgressBar value={project.progress} color={project.color} /></div><AvatarStack members={project.members.map((id) => members.find((item) => item.id === id)).filter(Boolean)} /></div>)}</div>
        </Panel>

        <Panel className="p-5">
          <SectionHeading title="Upcoming bookings" action={<Link to="/bookings" className="text-xs font-medium text-indigo-600">View all</Link>} />
          {upcoming.length ? <div className="space-y-4">{upcoming.map((booking) => { const workspace = workspaces.find((item) => item.id === booking.workspaceId); return <div key={booking.id} className="flex gap-3"><div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-indigo-50 text-indigo-700"><span className="text-[9px] font-semibold uppercase">{new Date(`${booking.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short' })}</span><span className="text-sm font-bold">{new Date(`${booking.date}T12:00:00`).getDate()}</span></div><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-800">{workspace?.name}</p><p className="mt-1 flex items-center gap-1 text-[10px] text-slate-400"><MapPin size={11} />{workspace?.location}</p><p className="mt-1 text-[10px] text-slate-500">{booking.startTime} – {booking.endTime} · {booking.type}</p></div></div> })}</div> : <p className="py-8 text-center text-xs text-slate-400">No upcoming bookings yet.</p>}
        </Panel>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel className="p-5"><SectionHeading title="Recent activity" action={<Link to="/team" className="text-xs text-slate-400 hover:text-indigo-600">See team</Link>} /><div className="space-y-4">{activity.length ? activity.map((item) => { const member = members.find((entry) => entry.id === item.userId); return <div className="flex items-start gap-3" key={`${item.id}-${item.action}`}><Avatar member={member} size="sm" /><p className="flex-1 text-xs leading-5 text-slate-500"><span className="font-semibold text-slate-800">{member?.name || 'A teammate'}</span> {item.action} <span className="font-medium text-slate-700">{item.target}</span><span className="block text-[10px] text-slate-400">{timeAgo(item.date)}</span></p><MoreHorizontal size={15} className="text-slate-300" /></div> }) : <p className="py-6 text-center text-xs text-slate-400">Project activity will appear here.</p>}</div></Panel>
        <Panel className="p-5"><SectionHeading title="Coming up next" action={<Clock3 size={15} className="text-slate-400" />} /><div className="space-y-3">{comingTasks.length ? comingTasks.map((task) => <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-3" key={task.id}><div className={`h-8 w-1 rounded-full ${task.priority === 'High' ? 'bg-rose-400' : 'bg-indigo-400'}`} /><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-700">{task.title}</p><p className="mt-1 truncate text-[10px] text-slate-400">{projects.find((project) => project.id === task.projectId)?.name}</p></div><span className="shrink-0 text-[10px] font-medium text-slate-500">{formatDate(task.dueDate)}</span></div>) : <p className="py-6 text-center text-xs text-slate-400">No upcoming task deadlines.</p>}</div></Panel>
      </div>
      {bookingOpen && <BookingForm workspaces={workspaces} onClose={() => setBookingOpen(false)} onSave={createBooking} />}
    </>
  )
}
