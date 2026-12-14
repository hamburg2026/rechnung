import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { loadTheme } from './theme'
import { registerSW } from 'virtual:pwa-register'

loadTheme()

// Neue Version: direkt nach dem Öffnen sofort übernehmen, sonst Hinweis mit Knopf anzeigen.
// Beim Zurückholen der App (z. B. am iPad aus dem Hintergrund) wird nach Updates gesucht.
const start = Date.now()
const updateSW = registerSW({
  onNeedRefresh() {
    if (Date.now() - start < 8000) updateSW(true)
    else { window.__neueVersion = true; window.dispatchEvent(new Event('neue-version')) }
  },
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const pruefe = () => reg.update().catch(() => {})
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pruefe() })
    setInterval(pruefe, 30 * 60 * 1000)
  },
})
window.__updateSW = updateSW

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
