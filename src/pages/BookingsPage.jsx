import { useMemo, useState } from 'react'
import { CalendarDays, Clock3, MapPin, Plus, Users, XCircle } from 'lucide-react'
import { Badge, Button, PageHeader, Panel } from '../components/common/UI'
import BookingForm from '../components/bookings/BookingForm'
import { useAppData } from '../hooks/AppDataContext'

const today = new Date().toISOString().slice(0, 10)

export default function BookingsPage() {
  const { bookings, cancelBooking, workspaces, createBooking } = useAppData()
  const [tab, setTab] = useState('Upcoming')
  const [showForm, setShowForm] = useState(false)
  const upcoming = useMemo(() => bookings.filter((item) => item.date >= today && item.status !== 'Cancelled').sort((a, b) => a.date.localeCompare(b.date)), [bookings])
  const past = useMemo(() => bookings.filter((item) => item.date < today || ['Cancelled', 'Completed'].includes(item.status)).sort((a, b) => b.date.localeCompare(a.date)), [bookings])
  const shown = tab === 'Upcoming' ? upcoming : past
  const cancelBookingForUser = (id) => {
    if (window.confirm('Cancel this booking?')) cancelBooking(id).catch(() => {})
  }

  return <><PageHeader eyebrow="Your space, your schedule" title="Bookings" description="Keep track of where you’re working and what’s coming up." action={<Button onClick={() => setShowForm(true)}><Plus size={16} /> New booking</Button>} />
    <div className="mb-5 flex items-center gap-1 border-b border-slate-200">{['Upcoming', 'Past'].map((item) => <button key={item} onClick={() => setTab(item)} className={`relative px-4 py-3 text-xs font-medium ${tab === item ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}>{item}<span className="ml-2 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">{item === 'Upcoming' ? upcoming.length : past.length}</span>{tab === item && <span className="absolute inset-x-0 bottom-[-1px] h-0.5 rounded-full bg-indigo-600" />}</button>)}</div>
    {shown.length ? <div className="space-y-3">{shown.map((booking) => { const workspace = workspaces.find((item) => item.id === booking.workspaceId); const date = new Date(`${booking.date}T12:00:00`); return <Panel key={booking.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5"><div className="flex items-center gap-4 sm:w-[245px]"><div className="flex h-[58px] w-[58px] shrink-0 flex-col items-center justify-center rounded-xl bg-indigo-50 text-indigo-700"><span className="text-[9px] font-semibold uppercase">{date.toLocaleDateString('en-US', { month: 'short' })}</span><span className="text-xl font-semibold">{date.getDate()}</span></div><div><h2 className="text-sm font-semibold text-slate-800">{workspace?.name || 'Workspace'}</h2><p className="mt-1 flex items-center gap-1 text-xs text-slate-400"><MapPin size={12} />{workspace?.location || 'Location unavailable'}</p></div></div><div className="flex flex-1 flex-wrap gap-x-7 gap-y-3 text-xs text-slate-500"><span className="flex items-center gap-2"><CalendarDays size={14} className="text-slate-400" />{date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span><span className="flex items-center gap-2"><Clock3 size={14} className="text-slate-400" />{booking.startTime} – {booking.endTime}</span><span className="flex items-center gap-2"><Users size={14} className="text-slate-400" />{booking.people} {booking.people === 1 ? 'person' : 'people'} · {booking.type}</span></div><div className="flex items-center justify-between gap-3 sm:justify-end"><Badge tone={booking.status === 'Confirmed' ? 'green' : booking.status === 'Pending' ? 'amber' : booking.status === 'Cancelled' ? 'red' : 'slate'}>{booking.status}</Badge>{tab === 'Upcoming' && <button onClick={() => cancelBookingForUser(booking.id)} className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-xs text-slate-400 transition hover:bg-rose-50 hover:text-rose-600" title="Cancel booking"><XCircle size={15} /><span className="sm:hidden">Cancel</span></button>}</div></Panel> })}</div> : <Panel><div className="py-16 text-center"><div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500"><CalendarDays size={20} /></div><h2 className="text-sm font-semibold text-slate-800">Nothing on the calendar</h2><p className="mt-1 text-xs text-slate-400">Your {tab.toLowerCase()} bookings will show up here.</p><Button className="mt-4" onClick={() => setShowForm(true)}><Plus size={15} /> Book a space</Button></div></Panel>}
    {showForm && <BookingForm workspaces={workspaces} onClose={() => setShowForm(false)} onSave={createBooking} />}
  </>
}
