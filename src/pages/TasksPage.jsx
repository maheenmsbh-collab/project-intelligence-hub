import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { CalendarDays, Filter, MoreHorizontal, Paperclip, Plus, Search, Trash2 } from 'lucide-react'
import { Avatar, Badge, Button, Field, inputClass, Modal, PageHeader, Panel } from '../components/common/UI'
import TaskAttachments from '../components/tasks/TaskAttachments'
import { useAppData } from '../hooks/AppDataContext'
import { getTaskAttachmentCount } from '../services/attachments'

const columns = ['To Do', 'In Progress', 'Completed']
const priorities = { High: 'red', Medium: 'amber', Low: 'slate' }

function attachmentCountKey(projectId, taskId) {
  return `${projectId}:${taskId}`
}

export default function TasksPage() {
  const { projectId } = useParams()
  const { projects, tasks, createTask, updateTask, deleteTask, members, setError } = useAppData()
  const [priorityFilter, setPriorityFilter] = useState('All priorities')
  const [memberFilter, setMemberFilter] = useState('All members')
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [attachmentCounts, setAttachmentCounts] = useState({})
  const [form, setForm] = useState({ title: '', description: '', projectId: projectId || projects[0]?.id || '', assignee: members[0]?.id || '', priority: 'Medium', dueDate: '', status: 'To Do' })
  const currentProject = projects.find((project) => project.id === projectId)
  const visible = tasks.filter((task) => (!projectId || task.projectId === projectId) && (priorityFilter === 'All priorities' || task.priority === priorityFilter) && (memberFilter === 'All members' || task.assignee === memberFilter) && task.title.toLowerCase().includes(query.toLowerCase()))
  const visibleTaskIds = visible.map((task) => attachmentCountKey(task.projectId, task.id)).join('|')

  useEffect(() => {
    let cancelled = false
    const tasksToLoad = visible.filter((task) => attachmentCounts[attachmentCountKey(task.projectId, task.id)] === undefined)
    let nextTask = 0

    async function loadNextCounts() {
      while (nextTask < tasksToLoad.length && !cancelled) {
        const task = tasksToLoad[nextTask]
        nextTask += 1
        try {
          const count = await getTaskAttachmentCount(task.projectId, task.id)
          if (!cancelled) setAttachmentCounts((current) => ({ ...current, [attachmentCountKey(task.projectId, task.id)]: count }))
        } catch (requestError) {
          if (!cancelled) setError(requestError.message)
        }
      }
    }

    const workerCount = Math.min(4, tasksToLoad.length)
    Promise.all(Array.from({ length: workerCount }, () => loadNextCounts()))
    return () => { cancelled = true }
  }, [visibleTaskIds, setError])

  const handleAttachmentCountChange = useCallback((changedProjectId, taskId, count) => {
    setAttachmentCounts((current) => ({ ...current, [attachmentCountKey(changedProjectId, taskId)]: count }))
  }, [])

  function openTask(task = null) {
    setEditing(task)
    setForm(task ? { ...task } : { title: '', description: '', projectId: projectId || projects[0]?.id || '', assignee: members[0]?.id || '', priority: 'Medium', dueDate: '', status: 'To Do' })
    setModal(true)
  }
  async function saveTask(event) {
    event.preventDefault()
    if (!form.title.trim() || !form.projectId || !form.dueDate) return
    try {
      if (editing) await updateTask(editing.id, form)
      else await createTask(form)
      setModal(false)
    } catch {}
  }
  function changeStatus(task, status) {
    updateTask(task.id, { status }).catch(() => {})
  }
  function removeTask(task) {
    if (window.confirm(`Delete “${task.title}”?`)) deleteTask(task.id).catch(() => {})
  }

  return <><PageHeader eyebrow={currentProject ? currentProject.name : 'Your personal workspace'} title={currentProject ? 'Project task board' : 'My tasks'} description={currentProject ? 'Keep the team moving, one task at a time.' : 'Your team’s work, all in one place.'} action={<Button onClick={() => openTask()}><Plus size={16} /> Add task</Button>} />
    <Panel className="mb-5 p-3"><div className="flex flex-col gap-3 sm:flex-row sm:items-center"><div className="relative min-w-[180px] flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a task..." className={`${inputClass} h-9 border-0 bg-slate-50 pl-9 focus:bg-white focus:ring-2`} /></div><div className="flex items-center gap-2"><Filter size={14} className="text-slate-400" /><select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)} className="input h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-600"><option>All priorities</option><option>High</option><option>Medium</option><option>Low</option></select><select value={memberFilter} onChange={(event) => setMemberFilter(event.target.value)} className="input h-9 max-w-[150px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-600"><option value="All members">All members</option>{members.map((member) => <option value={member.id} key={member.id}>{member.name}</option>)}</select></div></div></Panel>
    <div className="scrollbar-hidden -mx-1 flex gap-4 overflow-x-auto px-1 pb-4">{columns.map((column) => { const columnTasks = visible.filter((task) => task.status === column); return <div key={column} className="w-[290px] shrink-0 sm:w-[320px] xl:w-1/3"><div className="mb-3 flex items-center justify-between px-1"><div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${column === 'To Do' ? 'bg-slate-400' : column === 'In Progress' ? 'bg-indigo-500' : 'bg-emerald-500'}`} /><h2 className="text-xs font-semibold text-slate-700">{column}</h2><span className="rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] text-slate-500">{columnTasks.length}</span></div><button onClick={() => openTask()} className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-indigo-600" aria-label={`Add task to ${column}`}><Plus size={15} /></button></div><div className="min-h-[300px] space-y-3 rounded-2xl bg-slate-100/70 p-2.5">{columnTasks.map((task) => { const member = members.find((item) => item.id === task.assignee); const project = projects.find((item) => item.id === task.projectId); const attachmentCount = attachmentCounts[attachmentCountKey(task.projectId, task.id)]; return <Panel key={task.id} className="p-4"><div className="flex items-start justify-between gap-2"><button onClick={() => openTask(task)} className="text-left text-xs font-semibold leading-5 text-slate-800 hover:text-indigo-600">{task.title}</button><div className="group relative"><button className="rounded p-1 text-slate-300 hover:bg-slate-50 hover:text-slate-600" aria-label="Task options"><MoreHorizontal size={15} /></button><div className="absolute right-0 top-6 z-20 hidden w-36 rounded-lg border border-slate-200 bg-white p-1 shadow-lg group-focus-within:block group-hover:block"><button onClick={() => openTask(task)} className="block w-full rounded px-2 py-1.5 text-left text-[11px] text-slate-600 hover:bg-slate-50">Edit task</button><button onClick={() => removeTask(task)} className="flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-[11px] text-rose-600 hover:bg-rose-50"><Trash2 size={12} />Delete task</button></div></div></div><p className="mt-2 line-clamp-2 min-h-[32px] text-[11px] leading-4 text-slate-400">{task.description}</p><div className="mt-3 flex items-center justify-between"><Badge tone={priorities[task.priority]}>{task.priority} priority</Badge><select value={task.status} onChange={(event) => changeStatus(task, event.target.value)} aria-label={`Change status for ${task.title}`} className="max-w-[108px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-500 outline-none focus:border-indigo-300">{columns.map((status) => <option key={status}>{status}</option>)}</select></div><div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3"><div className="flex min-w-0 items-center gap-1.5"><Avatar member={member} size="sm" /><span className="truncate text-[10px] text-slate-500">{member?.name || 'Unassigned'}</span></div><span className="flex items-center gap-1 text-[10px] text-slate-400"><CalendarDays size={11} />{new Date(`${task.dueDate}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span></div><button type="button" onClick={() => openTask(task)} className="mt-2 inline-flex items-center gap-1.5 rounded-md py-1 text-[10px] font-medium text-slate-500 transition hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300" aria-label={`Open attachments for ${task.title}, ${attachmentCount ?? 'loading'} attachments`}><Paperclip size={12} className="text-indigo-500" /><span>Attachments · {attachmentCount ?? '…'}</span></button>{!currentProject && <p className="mt-1 truncate text-[10px] text-indigo-500">{project?.name}</p>}</Panel> })}{!columnTasks.length && <div className="rounded-xl border border-dashed border-slate-300 px-4 py-9 text-center text-[11px] text-slate-400">No tasks in this column</div>}</div></div> })}</div>
    {modal && <Modal title={editing ? 'Edit task' : 'Add a task'} onClose={() => setModal(false)}>
      <div className="space-y-5">
        <form className="space-y-4" onSubmit={saveTask}>
          <Field label="Task title"><input className={inputClass} autoFocus placeholder="What needs to get done?" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></Field>
          <Field label="Description"><textarea className={`${inputClass} min-h-[76px]`} placeholder="Add a few helpful details..." value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field>
          <Field label="Project"><select className={inputClass} value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })}>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Assignee"><select className={inputClass} value={form.assignee} onChange={(event) => setForm({ ...form, assignee: event.target.value })}>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></Field>
            <Field label="Priority"><select className={inputClass} value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}><option>High</option><option>Medium</option><option>Low</option></select></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Due date"><input className={inputClass} type="date" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} required /></Field>
            <Field label="Status"><select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{columns.map((status) => <option key={status}>{status}</option>)}</select></Field>
          </div>
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setModal(false)}>Cancel</Button><Button type="submit">{editing ? 'Save changes' : 'Add task'}</Button></div>
        </form>
        {editing && <TaskAttachments key={editing.id} projectId={editing.projectId} taskId={editing.id} onCountChange={handleAttachmentCountChange} />}
      </div>
    </Modal>}
  </>
}
