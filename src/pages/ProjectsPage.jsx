import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarDays, FolderPlus, MoreHorizontal, Pencil, Plus, Search, Users } from 'lucide-react'
import { AvatarStack, Badge, Button, Field, inputClass, Modal, PageHeader, Panel, ProgressBar } from '../components/common/UI'
import { useAppData } from '../hooks/AppDataContext'

const initialForm = { name: '', description: '', status: 'On track', progress: 0, start: new Date().toISOString().slice(0, 10), deadline: '', color: 'bg-indigo-500', members: [] }

export default function ProjectsPage() {
  const { projects, createProject, updateProject, members, tasks } = useAppData()
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState(initialForm)
  const [query, setQuery] = useState('')
  const [formError, setFormError] = useState('')
  const filtered = projects.filter((project) => project.name.toLowerCase().includes(query.toLowerCase()))

  function openForm(project = null) {
    setForm(project ? { ...project } : initialForm)
    setFormError('')
    setModal(project ? 'edit' : 'create')
  }
  async function saveProject(event) {
    event.preventDefault()
    if (form.deadline < form.start) {
      setFormError('The deadline must be on or after the project start date.')
      return
    }
    if (!form.members.length) {
      setFormError('Select at least one team member for this project.')
      return
    }
    try {
      if (modal === 'edit') await updateProject(form.id, form)
      else await createProject(form)
      setModal(null)
    } catch {}
  }
  return <><PageHeader eyebrow="Make great things happen" title="Projects" description={`${projects.length} projects across your team. Keep momentum going.`} action={<Button onClick={() => openForm()}><Plus size={16} /> New project</Button>} />
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div className="relative w-full max-w-[320px]"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search projects" className={`${inputClass} pl-9`} /></div><div className="flex gap-2"><Badge tone="green">{projects.filter((project) => project.status === 'On track').length} on track</Badge><Badge tone="amber">{projects.filter((project) => project.status === 'At risk').length} at risk</Badge></div></div>
    {filtered.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{filtered.map((project) => { const projectMembers = project.members.map((id) => members.find((member) => member.id === id)).filter(Boolean); const count = tasks.filter((task) => task.projectId === project.id).length; return <Panel key={project.id} className="overflow-hidden transition hover:shadow-lg hover:shadow-slate-200/50"><div className={`h-1 ${project.color}`} /><div className="p-5"><div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600`}><FolderPlus size={18} /></div><div className="min-w-0"><h2 className="truncate text-sm font-semibold text-slate-900">{project.name}</h2><p className="mt-0.5 text-[10px] text-slate-400">{count} tasks · {projectMembers.length} members</p></div></div><button onClick={() => openForm(project)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-50 hover:text-indigo-600" aria-label={`Edit ${project.name}`}><MoreHorizontal size={17} /></button></div><p className="mt-4 min-h-[42px] text-xs leading-5 text-slate-500">{project.description}</p><div className="mt-4 flex items-center justify-between"><Badge tone={project.status === 'At risk' ? 'amber' : project.status === 'Planning' ? 'purple' : 'green'}>{project.status}</Badge><div className="flex items-center gap-1.5 text-[10px] text-slate-400"><CalendarDays size={12} />Due {new Date(`${project.deadline}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div></div><div className="mt-5"><div className="mb-2 flex justify-between text-[10px]"><span className="text-slate-400">Project completion</span><span className="font-semibold text-slate-700">{project.progress}%</span></div><ProgressBar value={project.progress} color={project.color} /></div><div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4"><AvatarStack members={projectMembers} /><Link to={`/projects/${project.id}/tasks`} className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700">Open project <ArrowRight size={14} /></Link></div></div></Panel> })}</div> : <Panel><div className="py-14 text-center text-sm text-slate-500">No projects match your search.</div></Panel>}
    {modal && <Modal title={modal === 'edit' ? 'Edit project' : 'Create a project'} onClose={() => setModal(null)}><form className="space-y-4" onSubmit={saveProject}><Field label="Project name"><input className={inputClass} autoFocus placeholder="e.g. Member experience refresh" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></Field><Field label="Description"><textarea className={`${inputClass} min-h-[82px] resize-y`} placeholder="What are you building together?" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field><div className="grid grid-cols-2 gap-3"><Field label="Status"><select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option>On track</option><option>At risk</option><option>Planning</option></select></Field><Field label="Progress (%)"><input className={inputClass} type="number" min="0" max="100" value={form.progress} onChange={(event) => setForm({ ...form, progress: Number(event.target.value) })} /></Field></div><div className="grid grid-cols-2 gap-3"><Field label="Start date"><input className={inputClass} type="date" value={form.start} onChange={(event) => setForm({ ...form, start: event.target.value })} required /></Field><Field label="Deadline"><input className={inputClass} type="date" value={form.deadline} onChange={(event) => setForm({ ...form, deadline: event.target.value })} required /></Field></div><Field label="Project team"><div className="mt-2 grid grid-cols-2 gap-2">{members.map((member) => <label key={member.id} className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-xs text-slate-600 hover:bg-slate-50"><input type="checkbox" checked={form.members.includes(member.id)} onChange={() => setForm((current) => ({ ...current, members: current.members.includes(member.id) ? current.members.filter((memberId) => memberId !== member.id) : [...current.members, member.id] }))} className="accent-indigo-600" />{member.name}</label>)}</div></Field>{formError && <p className="text-xs text-rose-600">{formError}</p>}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setModal(null)}>Cancel</Button><Button type="submit">{modal === 'edit' ? 'Save changes' : 'Create project'}</Button></div></form></Modal>}
  </>
}
