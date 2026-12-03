import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { db } from './db/db'
import { seedIfEmpty } from './db/seed'

async function start() {
  await seedIfEmpty(db)
  // Daten im Browser dauerhaft halten (Safari/Chrome löschen sonst ggf. bei Speicherknappheit)
  navigator.storage?.persist?.().catch(() => {})
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

start()
