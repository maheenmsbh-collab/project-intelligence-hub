import { useState } from 'react'
import { CalendarDays, CheckCircle2 } from 'lucide-react'
import { Button, Field, inputClass, Modal } from '../common/UI'

const today = new Date().toISOString().slice(0, 10)

export default function BookingForm({ workspaces, onClose, onSave, initialWorkspace }) {
  const [form, setForm] = useState({ workspaceId: initialWorkspace || workspaces[0]?.id || '', type: 'Desk', date: '', startTime: '09:00', endTime: '17:00', people: 1 })
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (!form.workspaceId || !form.date || !form.startTime || !form.endTime) {
      setError('Please complete each required field.')
      return
    }
    if (form.date < today) {
      setError('Choose a date today or later.')
      return
    }
    if (form.startTime >= form.endTime) {
      setError('End time must be later than start time.')
      return
    }
    if (Number(form.people) < 1 || Number(form.people) > 20) {
      setError('Enter a group size between 1 and 20.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await onSave({ ...form, people: Number(form.people), status: 'Confirmed' })
      setSaved(true)
      window.setTimeout(onClose, 850)
    } catch (requestError) {
      setError(requestError.message || 'Unable to save the booking.')
    } finally {
      setSaving(false)
    }
  }

  if (saved) return <Modal title="You’re all set" onClose={onClose}><div className="py-5 text-center"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 size={26} /></div><p className="text-sm font-medium text-slate-800">Booking confirmed</p><p className="mt-1 text-xs text-slate-500">Your workspace is ready when you are.</p></div></Modal>

  return (
    <Modal title="Book a workspace" onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Workspace"><select className={inputClass} value={form.workspaceId} onChange={(event) => setForm({ ...form, workspaceId: event.target.value })}>{workspaces.map((workspace) => <option value={workspace.id} key={workspace.id}>{workspace.name} · {workspace.location}</option>)}</select></Field>
        <Field label="Booking type"><select className={inputClass} value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}><option>Desk</option><option>Meeting room</option></select></Field>
        <Field label="Date"><div className="relative"><CalendarDays size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className={`${inputClass} pl-9`} type="date" min={today} value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></div></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Start time"><input className={inputClass} type="time" step="900" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} /></Field><Field label="End time"><input className={inputClass} type="time" step="900" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} /></Field></div>
        <Field label="Number of people"><input className={inputClass} type="number" min="1" max="20" value={form.people} onChange={(event) => setForm({ ...form, people: event.target.value })} /></Field>
        {error && <p className="text-xs text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Checking availability…' : 'Confirm booking'}</Button></div>
      </form>
    </Modal>
  )
}
