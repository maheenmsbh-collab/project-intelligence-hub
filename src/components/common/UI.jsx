import { useEffect } from 'react'
import { X } from 'lucide-react'

export function PageHeader({ eyebrow, title, description, action }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="mb-2 text-xs font-semibold uppercase tracking-[0.13em] text-indigo-600">{eyebrow}</p>}
        <h1 className="text-[26px] font-semibold tracking-tight text-main">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function Panel({ children, className = '' }) {
  return <section className={`panel rounded-2xl border border-[#e8ebf0] bg-white shadow-[0_2px_8px_rgba(20,33,61,0.025)] ${className}`}>{children}</section>
}

export function Button({ children, variant = 'primary', className = '', ...props }) {
  const styles = {
    primary: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm shadow-indigo-200/50',
    secondary: 'border border-[#e3e7ed] bg-white text-slate-700 hover:bg-slate-50',
    ghost: 'text-slate-600 hover:bg-slate-100',
    danger: 'border border-rose-200 bg-white text-rose-600 hover:bg-rose-50',
  }
  return <button className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`} {...props}>{children}</button>
}

export function Avatar({ member, size = 'md' }) {
  if (!member) return <span className={`inline-flex items-center justify-center rounded-full bg-slate-100 font-semibold text-slate-500 ${size === 'sm' ? 'h-7 w-7 text-[10px]' : 'h-9 w-9 text-xs'}`}>?</span>
  const sizeClass = size === 'sm' ? 'h-7 w-7 text-[10px]' : size === 'lg' ? 'h-12 w-12 text-sm' : 'h-9 w-9 text-xs'
  return <span title={member.name} className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${member.color || 'bg-indigo-100 text-indigo-700'} ${sizeClass}`}>{member.initials}</span>
}

export function AvatarStack({ members = [], limit = 3, size = 'sm' }) {
  const shown = members.slice(0, limit)
  return <div className="flex items-center -space-x-2">{shown.map((member) => <span key={member.id} className="rounded-full border-2 border-white"><Avatar member={member} size={size} /></span>)}{members.length > limit && <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-slate-100 text-[10px] font-semibold text-slate-500">+{members.length - limit}</span>}</div>
}

export function Badge({ children, tone = 'slate' }) {
  const tones = {
    green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/10',
    blue: 'bg-blue-50 text-blue-700 ring-blue-600/10',
    amber: 'bg-amber-50 text-amber-700 ring-amber-600/10',
    red: 'bg-rose-50 text-rose-700 ring-rose-600/10',
    purple: 'bg-violet-50 text-violet-700 ring-violet-600/10',
    slate: 'bg-slate-100 text-slate-600 ring-slate-500/10',
  }
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset ${tones[tone] || tones.slate}`}>{children}</span>
}

export function ProgressBar({ value, color = 'bg-indigo-500' }) {
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>
}

export function Modal({ title, onClose, children, size = 'max-w-lg' }) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="modal-title" className={`modal-panel w-full ${size} max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl`}>
        <div className="mb-5 flex items-center justify-between gap-3"><h2 id="modal-title" className="text-lg font-semibold text-main">{title}</h2><button onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close dialog"><X size={18} /></button></div>
        {children}
      </div>
    </div>
  )
}

export const inputClass = 'input w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100'

export function Field({ label, children, error }) {
  return <label className="block space-y-1.5"><span className="text-xs font-medium text-slate-600">{label}</span>{children}{error && <span className="block text-xs text-rose-600">{error}</span>}</label>
}

export function EmptyState({ title, description, action }) {
  return <div className="flex flex-col items-center justify-center px-6 py-14 text-center"><div className="mb-3 h-11 w-11 rounded-2xl bg-indigo-50" /><h3 className="text-sm font-semibold text-main">{title}</h3><p className="mt-1 max-w-sm text-sm text-muted">{description}</p>{action && <div className="mt-4">{action}</div>}</div>
}

export function SectionHeading({ title, action }) {
  return <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-sm font-semibold text-main">{title}</h2>{action}</div>
}
