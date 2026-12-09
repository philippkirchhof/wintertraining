import { lazy } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { UpdateHint } from './components/UpdateHint'
import TodayPage from './pages/TodayPage'
import LogPage from './pages/LogPage'
import HistoryPage from './pages/HistoryPage'
import SessionDetailPage from './pages/SessionDetailPage'
import TemplatesPage from './pages/TemplatesPage'
import BikeWorkoutEditPage from './pages/BikeWorkoutEditPage'
import GymTemplateEditPage from './pages/GymTemplateEditPage'
import SettingsPage from './pages/SettingsPage'
import MorePage from './pages/MorePage'
import PhasesPage from './pages/PhasesPage'
import TimerPage from './pages/TimerPage'

// Seiten mit Diagrammen (Recharts) erst bei Bedarf laden
const BodyPage = lazy(() => import('./pages/BodyPage'))
const FtpPage = lazy(() => import('./pages/FtpPage'))
const ProgressPage = lazy(() => import('./pages/ProgressPage'))

export default function App() {
  return (
    <HashRouter>
      <UpdateHint />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<TodayPage />} />
          <Route path="eintragen" element={<LogPage />} />
          <Route path="verlauf" element={<HistoryPage />} />
          <Route path="verlauf/:id" element={<SessionDetailPage />} />
          <Route path="fortschritt" element={<ProgressPage />} />
          <Route path="koerper" element={<BodyPage />} />
          <Route path="mehr" element={<MorePage />} />
          <Route path="ftp" element={<FtpPage />} />
          <Route path="phasen" element={<PhasesPage />} />
          <Route path="vorlagen" element={<TemplatesPage />} />
          <Route path="vorlagen/rad/:id" element={<BikeWorkoutEditPage />} />
          <Route path="vorlagen/gym/:id" element={<GymTemplateEditPage />} />
          <Route path="einstellungen" element={<SettingsPage />} />
          <Route path="timer" element={<TimerPage />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
