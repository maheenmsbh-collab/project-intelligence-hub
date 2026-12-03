import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import Layout from './components/layout/Layout'
import AuthPage from './pages/AuthPage'
import { useAuth } from './auth/AuthContext'

const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const WorkspacesPage = lazy(() => import('./pages/WorkspacesPage'))
const BookingsPage = lazy(() => import('./pages/BookingsPage'))
const ProjectsPage = lazy(() => import('./pages/ProjectsPage'))
const TasksPage = lazy(() => import('./pages/TasksPage'))
const NotesPage = lazy(() => import('./pages/NotesPage'))
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'))
const TeamPage = lazy(() => import('./pages/TeamPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))

function Page({ component: Component }) {
  return <Suspense fallback={<div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-400">Loading page…</div>}><Component /></Suspense>
}

export default function App() {
  const { isAuthenticated, isLoading } = useAuth()
  if (isLoading) return <div className="flex min-h-screen items-center justify-center bg-[#f7f8fa] text-sm text-slate-400">Restoring your session…</div>
  if (!isAuthenticated) return <AuthPage />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Page component={DashboardPage} />} />
        <Route path="workspaces" element={<Page component={WorkspacesPage} />} />
        <Route path="workspaces/:workspaceId" element={<Page component={WorkspacesPage} />} />
        <Route path="bookings" element={<Page component={BookingsPage} />} />
        <Route path="projects" element={<Page component={ProjectsPage} />} />
        <Route path="projects/:projectId/tasks" element={<Page component={TasksPage} />} />
        <Route path="tasks" element={<Page component={TasksPage} />} />
        <Route path="notes" element={<Page component={NotesPage} />} />
        <Route path="analytics" element={<Page component={AnalyticsPage} />} />
        <Route path="team" element={<Page component={TeamPage} />} />
        <Route path="settings" element={<Page component={SettingsPage} />} />
      </Route>
    </Routes>
  )
}
