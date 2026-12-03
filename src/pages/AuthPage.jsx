import { useState } from 'react'
import { Activity, ArrowRight, KeyRound, Mail, UserRound } from 'lucide-react'
import { Button, inputClass } from '../components/common/UI'
import { useAuth } from '../auth/AuthContext'

const demoUsers = [
  { id: 'm1', name: 'Olivia Rhye · Admin' },
  { id: 'm2', name: 'Phoenix Baker' },
  { id: 'm3', name: 'Lana Steiner' },
  { id: 'm4', name: 'Demi Wilkinson' },
  { id: 'm5', name: 'Candice Wu' },
]

export default function AuthPage() {
  const { signIn, signUp, confirmSignUp, resendConfirmation, localDemoMode } = useAuth()
  const [mode, setMode] = useState('signIn')
  const [confirmationRequired, setConfirmationRequired] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', password: '', code: '', demoUserId: 'm1' })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    setError('')
    setNotice('')
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (localDemoMode) {
        await signIn({ demoUserId: form.demoUserId })
      } else if (confirmationRequired) {
        await confirmSignUp({ email: form.email, code: form.code })
        setConfirmationRequired(false)
        setMode('signIn')
        setNotice('Email confirmed. Sign in to continue.')
      } else if (mode === 'signUp') {
        await signUp(form)
        setConfirmationRequired(true)
        setNotice('Check your email for the confirmation code.')
      } else {
        await signIn(form)
      }
    } catch (requestError) {
      setError(requestError.message || 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function resendCode() {
    setBusy(true)
    setError('')
    try {
      await resendConfirmation(form.email)
      setNotice('A new confirmation code has been sent.')
    } catch (requestError) {
      setError(requestError.message || 'Unable to resend the code.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f8fa] px-4 py-10">
      <section className="panel w-full max-w-[440px] rounded-3xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white"><Activity size={21} /></div>
          <div><p className="text-lg font-bold tracking-tight text-slate-900">orbit<span className="text-indigo-600">.</span></p><p className="text-[10px] tracking-wide text-slate-400">WORK, TOGETHER</p></div>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{localDemoMode ? 'Welcome to your workspace' : confirmationRequired ? 'Confirm your email' : mode === 'signUp' ? 'Create your account' : 'Welcome back'}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">{localDemoMode ? 'Choose a demo teammate to continue. This local-only identity is not used in production.' : confirmationRequired ? `Enter the code sent to ${form.email}.` : mode === 'signUp' ? 'Create an account to start collaborating with your team.' : 'Sign in to continue to your projects and workspaces.'}</p>

        <form className="mt-7 space-y-4" onSubmit={submit}>
          {localDemoMode ? (
            <label className="block text-xs font-medium text-slate-700">Continue as
              <select className={`${inputClass} mt-1.5`} value={form.demoUserId} onChange={(event) => update('demoUserId', event.target.value)}>
                {demoUsers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
              </select>
            </label>
          ) : confirmationRequired ? (
            <label className="block text-xs font-medium text-slate-700">Confirmation code
              <span className="relative mt-1.5 block"><KeyRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className={`${inputClass} pl-9`} autoComplete="one-time-code" inputMode="numeric" value={form.code} onChange={(event) => update('code', event.target.value)} required /></span>
            </label>
          ) : (
            <>
              {mode === 'signUp' && <label className="block text-xs font-medium text-slate-700">Full name
                <span className="relative mt-1.5 block"><UserRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className={`${inputClass} pl-9`} autoComplete="name" value={form.name} onChange={(event) => update('name', event.target.value)} required maxLength={100} /></span>
              </label>}
              <label className="block text-xs font-medium text-slate-700">Email address
                <span className="relative mt-1.5 block"><Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className={`${inputClass} pl-9`} type="email" autoComplete="email" value={form.email} onChange={(event) => update('email', event.target.value)} required /></span>
              </label>
              <label className="block text-xs font-medium text-slate-700">Password
                <span className="relative mt-1.5 block"><KeyRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className={`${inputClass} pl-9`} type="password" autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'} value={form.password} onChange={(event) => update('password', event.target.value)} required minLength={mode === 'signUp' ? 12 : 1} /></span>
              </label>
            </>
          )}
          {error && <p role="alert" className="text-xs leading-5 text-rose-600">{error}</p>}
          {notice && <p role="status" className="text-xs leading-5 text-emerald-700">{notice}</p>}
          <Button type="submit" disabled={busy} className="w-full justify-center">{busy ? 'Please wait…' : confirmationRequired ? 'Confirm email' : localDemoMode ? 'Continue to Orbit' : mode === 'signUp' ? 'Create account' : 'Sign in'} <ArrowRight size={15} /></Button>
          {confirmationRequired && <button type="button" onClick={resendCode} disabled={busy} className="w-full py-2 text-xs font-medium text-indigo-600 hover:text-indigo-700">Resend confirmation code</button>}
        </form>

        {!localDemoMode && !confirmationRequired && <p className="mt-6 text-center text-xs text-slate-500">{mode === 'signUp' ? 'Already have an account?' : 'New to Orbit?'} <button onClick={() => { setMode(mode === 'signUp' ? 'signIn' : 'signUp'); setError(''); setNotice('') }} className="font-medium text-indigo-600 hover:text-indigo-700">{mode === 'signUp' ? 'Sign in' : 'Create an account'}</button></p>}
        {!localDemoMode && !hasCognitoConfigMessage() && <p className="mt-5 rounded-xl bg-amber-50 p-3 text-[11px] leading-5 text-amber-800">Cognito sign-in is unavailable until the VITE_COGNITO_* settings are configured.</p>}
      </section>
    </main>
  )
}

function hasCognitoConfigMessage() {
  return Boolean(import.meta.env.VITE_COGNITO_REGION && import.meta.env.VITE_COGNITO_USER_POOL_ID && import.meta.env.VITE_COGNITO_CLIENT_ID)
}
