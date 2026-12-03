import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { apiRequest } from '../services/api'
import { usePersistedState } from './usePersistedState'
import { useAuth } from '../auth/AuthContext'

const AppDataContext = createContext(null)
const avatarColors = ['bg-violet-100 text-violet-700', 'bg-blue-100 text-blue-700', 'bg-rose-100 text-rose-700', 'bg-amber-100 text-amber-700', 'bg-emerald-100 text-emerald-700', 'bg-sky-100 text-sky-700']

function presentMember(member, index) {
  return {
    ...member,
    role: member.title || (member.role === 'admin' ? 'Workspace admin' : 'Team member'),
    initials: member.name.split(/\s+/).slice(0, 2).map((part) => part[0].toUpperCase()).join(''),
    color: avatarColors[index % avatarColors.length],
  }
}

export function AppDataProvider({ children }) {
  const { isAuthenticated, user } = useAuth()
  const [projects, setProjects] = useState([])
  const [tasks, setTasks] = useState([])
  const [bookings, setBookings] = useState([])
  const [notes, setNotes] = useState([])
  const [members, setMembers] = useState([])
  const [workspaces, setWorkspaces] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [currentUser, setCurrentUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [darkMode, setDarkMode] = usePersistedState('orbit-dark-mode', false)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
  }, [darkMode])

  const refresh = useCallback(async () => {
    if (!isAuthenticated) {
      setProjects([])
      setTasks([])
      setBookings([])
      setNotes([])
      setMembers([])
      setWorkspaces([])
      setAnalytics(null)
      setCurrentUser(null)
      setLoading(false)
      setError('')
      return
    }
    setLoading(true)
    setError('')
    try {
      let profile = await apiRequest('/users/me')
      if (user?.email && profile.email !== user.email) {
        profile = await apiRequest('/users/me', {
          method: 'PUT',
          body: {
            name: user.name || profile.name || 'New member',
            email: user.email,
            role: profile.title || 'Team member',
          },
        })
      }
      setCurrentUser(profile)
     // Load data in smaller batches to avoid overwhelming Lambda concurrency.
await Promise.all([
  apiRequest('/projects').then(setProjects),
  apiRequest('/tasks').then(setTasks),
  apiRequest('/workspaces').then(setWorkspaces),
])

await Promise.all([
  apiRequest('/bookings').then(setBookings),
  apiRequest('/meetings').then(setNotes),
  apiRequest('/users').then((items) => setMembers(items.map(presentMember))),
])

await apiRequest('/analytics/dashboard').then(setAnalytics)
    } catch (requestError) {
      setError(requestError.message)
      throw requestError
    } finally {
      setLoading(false)
    }
  }, [isAuthenticated, user?.email, user?.name])

  useEffect(() => {
    refresh().catch((requestError) => console.error('Unable to load application data:', requestError))
  }, [refresh])

  const mutate = useCallback(async (request, message) => {
    setError('')
    try {
      const result = await request()
      await refresh()
      setNotice(message)
      window.setTimeout(() => setNotice(''), 2600)
      return result
    } catch (requestError) {
      setError(requestError.message)
      throw requestError
    }
  }, [refresh])

  const actions = useMemo(() => ({
    createProject: (project) => mutate(() => apiRequest('/projects', { method: 'POST', body: project }), 'Project created.'),
    updateProject: (projectId, project) => mutate(() => apiRequest(`/projects/${projectId}`, { method: 'PUT', body: project }), 'Project updated.'),
    deleteProject: (projectId) => mutate(() => apiRequest(`/projects/${projectId}`, { method: 'DELETE' }), 'Project deleted.'),
    createTask: ({ projectId, ...task }) => mutate(() => apiRequest(`/projects/${projectId}/tasks`, { method: 'POST', body: task }), 'Task created.'),
    updateTask: (taskId, patch) => mutate(() => apiRequest(`/tasks/${taskId}`, { method: 'PUT', body: patch }), 'Task updated.'),
    deleteTask: (taskId) => mutate(() => apiRequest(`/tasks/${taskId}`, { method: 'DELETE' }), 'Task deleted.'),
    createBooking: async (booking) => {
      let resourceId = booking.resourceId
      if (!resourceId) {
        const params = new URLSearchParams({ date: booking.date, type: booking.type, startTime: booking.startTime, endTime: booking.endTime })
        const availability = await apiRequest(`/workspaces/${booking.workspaceId}/availability?${params}`)
        resourceId = availability.availableResources[0]
        if (!resourceId) throw new Error('No matching spaces are available for this time. Try a different time or location.')
      }
      return mutate(() => apiRequest('/bookings', { method: 'POST', body: { ...booking, resourceId } }), 'Booking confirmed.')
    },
    cancelBooking: (bookingId) => mutate(() => apiRequest(`/bookings/${bookingId}`, { method: 'DELETE' }), 'Booking cancelled.'),
    updateBooking: (bookingId, booking) => mutate(() => apiRequest(`/bookings/${bookingId}`, { method: 'PUT', body: booking }), 'Booking updated.'),
    createNote: (note) => {
      const { projectId, ...body } = note
      return mutate(() => apiRequest(`/projects/${projectId}/meetings`, { method: 'POST', body }), 'Meeting notes saved.')
    },
    updateNote: (noteId, note) => mutate(() => apiRequest(`/meetings/${noteId}`, { method: 'PUT', body: note }), 'Meeting notes updated.'),
    deleteNote: (noteId) => mutate(() => apiRequest(`/meetings/${noteId}`, { method: 'DELETE' }), 'Meeting notes deleted.'),
    inviteMember: (member) => mutate(() => apiRequest('/users', { method: 'POST', body: member }), 'Team member added.'),
    updateProfile: (profile) => mutate(() => apiRequest('/users/me', { method: 'PUT', body: profile }), 'Profile updated.'),
  }), [mutate])

  return (
    <AppDataContext.Provider value={{ projects, tasks, bookings, notes, members, workspaces, analytics, currentUser, darkMode, setDarkMode, loading, error, setError, notice, refresh, ...actions }}>
      {children}
    </AppDataContext.Provider>
  )
}

export function useAppData() {
  const context = useContext(AppDataContext)
  if (!context) throw new Error('useAppData must be used within AppDataProvider')
  return context
}
