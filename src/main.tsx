import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { db } from './db/db'
import { seedIfEmpty } from './db/seed'
import { restoreStartRoute } from './lib/lastRoute'
import { startPwa } from './lib/pwa'

async function start() {
  await seedIfEmpty(db)
  // Daten dauerhaft halten, damit iOS/Safari sie bei Speicherknappheit nicht löscht
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) await navigator.storage.persist?.()
  } catch {
    /* nicht unterstützt */
  }
  // Nach dem Neuladen wieder auf der laufenden Einheit bzw. dem letzten Screen landen
  await restoreStartRoute(db).catch(() => {})
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

start()
startPwa()
