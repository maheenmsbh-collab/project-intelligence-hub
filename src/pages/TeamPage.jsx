import { useState } from 'react'
import { Mail, Plus, Search, Users } from 'lucide-react'
import { Avatar, Badge, Button, Field, inputClass, Modal, PageHeader, Panel } from '../components/common/UI'
import { useAppData } from '../hooks/AppDataContext'

export default function TeamPage() {
  const { members, inviteMember, projects, tasks } = useAppData()
  const [query, setQuery] = useState('')
  const [showInvite, setShowInvite] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', role: 'Team member' })
  const [error, setError] = useState('')
  const filtered = members.filter((member) => `${member.name} ${member.email} ${member.role}`.toLowerCase().includes(query.toLowerCase()))

  function invite(event) {
    event.preventDefault()
    const name = form.name.trim()
    const email = form.email.trim().toLowerCase()
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter a name and a valid email address.')
      return
    }
    if (members.some((member) => member.email.toLowerCase() === email)) {
      setError('This email is already a team member.')
      return
    }
    inviteMember({ name, email, role: form.role }).then(() => {
      setShowInvite(false)
      setForm({ name: '', email: '', role: 'Team member' })
      setError('')
    }).catch((requestError) => setError(requestError.message))
  }

  return <><PageHeader eyebrow="Better, together" title="Team members" description="Meet the people making good work happen." action={<Button onClick={() => setShowInvite(true)}><Plus size={16} /> Invite member</Button>} />
    <Panel className="mb-5 p-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="relative w-full max-w-[340px]"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className={`${inputClass} pl-9`} placeholder="Search your team..." value={query} onChange={(event) => setQuery(event.target.value)} /></div><p className="flex items-center gap-2 text-xs text-slate-500"><Users size={15} />{members.length} team members</p></div></Panel>
    {filtered.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filtered.map((member) => { const assignedProjects = projects.filter((project) => project.members.includes(member.id)); const assignedTasks = tasks.filter((task) => task.assignee === member.id && task.status !== 'Completed'); return <Panel className="p-5" key={member.id}><div className="flex items-start justify-between"><div className="flex items-center gap-3"><Avatar member={member} size="lg" /><div><h2 className="text-sm font-semibold text-slate-800">{member.name}</h2><p className="mt-0.5 text-xs text-slate-400">{member.role}</p></div></div><Badge tone={member.id === members[0]?.id ? 'purple' : 'green'}>{member.id === members[0]?.id ? 'Admin' : 'Active'}</Badge></div><a href={`mailto:${member.email}`} className="mt-4 flex items-center gap-2 text-xs text-slate-500 hover:text-indigo-600"><Mail size={13} />{member.email}</a><div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4"><div><p className="text-[10px] text-slate-400">Projects</p><p className="mt-1 text-lg font-semibold text-slate-800">{assignedProjects.length}</p></div><div><p className="text-[10px] text-slate-400">Open tasks</p><p className="mt-1 text-lg font-semibold text-slate-800">{assignedTasks.length}</p></div></div><div className="mt-3 flex flex-wrap gap-1.5">{assignedProjects.slice(0, 3).map((project) => <span key={project.id} className="max-w-full truncate rounded-md bg-slate-50 px-2 py-1 text-[10px] text-slate-500">{project.name}</span>)}</div></Panel> })}</div> : <Panel><div className="py-12 text-center text-sm text-slate-500">No team members match that search.</div></Panel>}
    {showInvite && <Modal title="Invite a team member" onClose={() => { setShowInvite(false); setError('') }}><form className="space-y-4" onSubmit={invite}><p className="text-xs leading-5 text-slate-500">Add a teammate to your workspace. They’ll appear here in your local demo team.</p><Field label="Full name"><input className={inputClass} autoFocus value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Jamie Chen" required /></Field><Field label="Email address"><input className={inputClass} type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="jamie@company.com" required /></Field><Field label="Role"><select className={inputClass} value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{['Team member', 'Product Designer', 'Engineering Lead', 'Product Manager', 'Researcher', 'Frontend Developer'].map((role) => <option key={role}>{role}</option>)}</select></Field>{error && <p className="text-xs text-rose-600">{error}</p>}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setShowInvite(false)}>Cancel</Button><Button type="submit"><Mail size={14} /> Add member</Button></div></form></Modal>}
  </>
}
