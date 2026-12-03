import { useEffect, useState } from 'react'
import { Bell, Check, Moon, Sun, UserRound } from 'lucide-react'
import { Avatar, Button, Field, inputClass, PageHeader, Panel } from '../components/common/UI'
import { useAppData } from '../hooks/AppDataContext'
import { usePersistedState } from '../hooks/usePersistedState'

export default function SettingsPage() {
  const { members, updateProfile, darkMode, setDarkMode } = useAppData()
  const member = members[0]
  const [profile, setProfile] = useState({ name: '', email: '', role: '' })
  const [profileError, setProfileError] = useState('')
  const [notifications, setNotifications] = usePersistedState('orbit-notifications', { projectUpdates: true, bookingReminders: true, weeklyDigest: false })
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (member) setProfile({ name: member.name, email: member.email, role: member.role })
  }, [member?.name, member?.email, member?.role])

  async function saveProfile(event) {
    event.preventDefault()
    if (!profile.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) {
      setProfileError('Enter your name and a valid email address.')
      return
    }
    setProfileError('')
    try {
      await updateProfile({ name: profile.name.trim(), email: profile.email.trim(), role: profile.role })
      setSaved(true)
      window.setTimeout(() => setSaved(false), 2200)
    } catch (requestError) {
      setProfileError(requestError.message)
    }
  }

  return <><PageHeader eyebrow="Make Orbit yours" title="Settings" description="Manage your profile, preferences, and notifications." />
    <div className="grid gap-5 lg:grid-cols-[210px_1fr]">
      <Panel className="h-fit p-2"><div className="space-y-1">{[{ title: 'Profile', icon: UserRound }, { title: 'Preferences', icon: Sun }, { title: 'Notifications', icon: Bell }].map(({ title, icon: Icon }, index) => <a key={title} href={`#${title.toLowerCase()}`} className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs ${index === 0 ? 'bg-indigo-50 font-medium text-indigo-700' : 'text-slate-500 hover:bg-slate-50'}`}><Icon size={15} />{title}</a>)}</div></Panel>
      <div className="space-y-5">
        <Panel id="profile" className="p-5 sm:p-6"><div className="mb-5 flex items-center gap-3"><Avatar member={member} size="lg" /><div><h2 className="text-sm font-semibold text-slate-800">Profile information</h2><p className="mt-1 text-xs text-slate-400">Update your personal details.</p></div></div><form onSubmit={saveProfile} className="max-w-2xl space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="Full name"><input className={inputClass} value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} required /></Field><Field label="Email address"><input className={inputClass} type="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} required /></Field></div><Field label="Role"><input className={inputClass} value={profile.role} onChange={(event) => setProfile({ ...profile, role: event.target.value })} /></Field>{profileError && <p role="alert" className="text-xs text-rose-600">{profileError}</p>}<div className="flex items-center gap-3 pt-1"><Button type="submit">Save changes</Button>{saved && <span className="flex items-center gap-1 text-xs text-emerald-600"><Check size={14} />Saved</span>}</div></form></Panel>
        <Panel id="preferences" className="p-5 sm:p-6"><h2 className="text-sm font-semibold text-slate-800">Appearance</h2><p className="mt-1 text-xs text-slate-400">Choose how Orbit looks on this device.</p><div className="mt-4 flex flex-wrap gap-3"><button onClick={() => setDarkMode(false)} className={`flex w-full max-w-[210px] items-center gap-3 rounded-xl border p-3 text-left transition ${!darkMode ? 'border-indigo-300 bg-indigo-50/60 ring-2 ring-indigo-100' : 'border-slate-200 hover:bg-slate-50'}`}><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-amber-500 shadow-sm"><Sun size={17} /></span><span><b className="block text-xs text-slate-800">Light</b><span className="mt-0.5 block text-[10px] text-slate-400">Bright and focused</span></span></button><button onClick={() => setDarkMode(true)} className={`flex w-full max-w-[210px] items-center gap-3 rounded-xl border p-3 text-left transition ${darkMode ? 'border-indigo-300 bg-indigo-50/60 ring-2 ring-indigo-100' : 'border-slate-200 hover:bg-slate-50'}`}><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 text-indigo-200"><Moon size={17} /></span><span><b className="block text-xs text-slate-800">Dark</b><span className="mt-0.5 block text-[10px] text-slate-400">Easy on the eyes</span></span></button></div></Panel>
        <Panel id="notifications" className="p-5 sm:p-6"><div className="mb-3"><h2 className="text-sm font-semibold text-slate-800">Notifications</h2><p className="mt-1 text-xs text-slate-400">Choose what updates you’d like to receive.</p></div>{[{ key: 'projectUpdates', title: 'Project updates', detail: 'Get notified when teammates update a project.' }, { key: 'bookingReminders', title: 'Booking reminders', detail: 'A reminder before your workspace booking.' }, { key: 'weeklyDigest', title: 'Weekly digest', detail: 'A Monday summary of your team’s progress.' }].map(({ key, title, detail }) => <label key={key} className="flex cursor-pointer items-center justify-between gap-4 border-t border-slate-100 py-4"><span><span className="block text-xs font-medium text-slate-700">{title}</span><span className="mt-1 block text-[11px] text-slate-400">{detail}</span></span><input type="checkbox" checked={notifications[key]} onChange={(event) => setNotifications({ ...notifications, [key]: event.target.checked })} className="h-4 w-4 accent-indigo-600" /></label>)}</Panel>
      </div>
    </div>
  </>
}
