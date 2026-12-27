import { useState, useEffect, Component } from 'react'
import { THEMES, applyTheme, loadTheme } from './theme'
import { DataProvider, useData } from './DataContext'
import Uebersicht from './components/Uebersicht'
import Rechnungen from './components/Rechnungen'
import Hinzufuegen from './components/Hinzufuegen'
import Rechnungssteller from './components/Rechnungssteller'
import Export from './components/Export'
import Auswertung from './components/Auswertung'
import Einkaeufe from './components/Einkaeufe'
import Steuer from './components/Steuer'
import Massen from './components/Massen'
import DataBackup from './components/DataBackup'
import Sync from './components/Sync'

class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(error) { return { error } }
  reset() {
    // Versuch: kaputte localStorage-Daten isolieren
    this.setState({ error: null })
  }
  render() {
    if (!this.state.error) return this.props.children
    const msg = this.state.error?.message || String(this.state.error)
    const stack = this.state.error?.stack || ''
    return (
      <div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff', padding: '2rem' }}>
        <div style={{ maxWidth: 600, width: '100%', fontFamily: 'monospace' }}>
          <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>⚠️</div>
          <h2 style={{ margin: '0 0 0.5rem', fontFamily: 'sans-serif', color: '#dc2626' }}>Anwendungsfehler</h2>
          <p style={{ margin: '0 0 1rem', fontFamily: 'sans-serif', color: '#374151', fontSize: '0.9rem' }}>
            Bitte diesen Fehlertext kopieren und melden:
          </p>
          <pre style={{ background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: 8, padding: '1rem', fontSize: '0.75rem', whiteSpace: 'pre-wrap', wordBreak: 'break-all', maxHeight: 300, overflow: 'auto', color: '#7f1d1d' }}>
            {msg}{'\n\n'}{stack}
          </pre>
          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
            <button onClick={() => this.reset()} style={{ padding: '0.5rem 1rem', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontFamily: 'sans-serif' }}>
              Neu versuchen
            </button>
            <button onClick={() => { sessionStorage.removeItem('pin_ok'); window.location.reload() }} style={{ padding: '0.5rem 1rem', background: '#e5e7eb', color: '#374151', border: 'none', borderRadius: 6, cursor: 'pointer', fontFamily: 'sans-serif' }}>
              Abmelden &amp; neu laden
            </button>
          </div>
        </div>
      </div>
    )
  }
}

const PIN_KEY = 'rechnung_pin_hash'

function hashPin(pin) {
  let h = 5381
  const s = pin + '::rechnung::2026'
  for (let i = 0; i < s.length; i++) h = (Math.imul(33, h) ^ s.charCodeAt(i)) >>> 0
  return h.toString(36)
}

const Pruefen = (p) => <Rechnungen {...p} nurPruefen />

const NAV_GROUPS = [
  {
    label: 'Ablage',
    items: [
      { id: 'uebersicht',  label: 'Übersicht',   icon: '📊', component: Uebersicht },
      { id: 'rechnungen',  label: 'Rechnungen',  icon: '🧾', component: Rechnungen },
    ],
  },
  {
    label: 'Eingang',
    items: [
      { id: 'hinzufuegen', label: 'Hinzufügen',  icon: '➕', component: Hinzufuegen },
      { id: 'pruefen',     label: 'Zu prüfen',   icon: '⚠️', component: Pruefen, zaehler: true },
    ],
  },
  {
    label: 'Auswerten',
    items: [
      { id: 'auswertung',  label: 'Auswertung',  icon: '📈', component: Auswertung },
      { id: 'einkaeufe',   label: 'Einkäufe',    icon: '🛒', component: Einkaeufe },
      { id: 'steuer',      label: 'Steuer',      icon: '🗂️', component: Steuer },
    ],
  },
  {
    label: 'Verwaltung',
    items: [
      { id: 'regeln', label: 'Rechnungssteller', icon: '🏷️', component: Rechnungssteller },
      { id: 'massen', label: 'Massenänderung',   icon: '✏️', component: Massen },
      { id: 'export', label: 'ZIP-Export',       icon: '📦', component: Export },
    ],
  },
  {
    label: 'Daten',
    items: [
      { id: 'sync',       label: 'iCloud-Abgleich', icon: '☁️', component: Sync },
      { id: 'dataBackup', label: 'Datensicherung',  icon: '💾', component: DataBackup },
    ],
  },
]

const ALL_ITEMS = NAV_GROUPS.flatMap(g => g.items)

function PinScreen({ onUnlocked }) {
  const hasPin = !!localStorage.getItem(PIN_KEY)
  const [step,    setStep]    = useState(hasPin ? 'enter' : 'set1')
  const [pin1,    setPin1]    = useState('')
  const [pin2,    setPin2]    = useState('')
  const [error,   setError]   = useState('')

  function handleEnter(e) {
    e.preventDefault()
    if (hashPin(pin1) === localStorage.getItem(PIN_KEY)) {
      sessionStorage.setItem('pin_ok', '1')
      onUnlocked()
    } else {
      setError('Falscher PIN. Bitte erneut versuchen.')
      setPin1('')
    }
  }

  function handleSet(e) {
    e.preventDefault()
    if (pin1.length < 4) { setError('Mindestens 4 Stellen.'); return }
    if (step === 'set1') { setStep('set2'); setError(''); return }
    if (pin1 !== pin2)   { setError('PINs stimmen nicht überein.'); setPin2(''); return }
    localStorage.setItem(PIN_KEY, hashPin(pin1))
    sessionStorage.setItem('pin_ok', '1')
    onUnlocked()
  }

  const screenStyle = {
    position: 'fixed', inset: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'var(--color-bg)',
  }
  const cardStyle = {
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: 16,
    padding: '2.5rem 2rem',
    width: '100%', maxWidth: 360,
    boxShadow: '0 8px 32px rgba(0,0,0,0.10)',
    textAlign: 'center',
  }
  const inputStyle = {
    width: '100%', fontSize: '1.4rem', letterSpacing: '0.3em',
    textAlign: 'center', padding: '0.6rem 0.5rem',
    border: '1px solid var(--color-border)', borderRadius: 8,
    marginTop: '1rem', fontFamily: 'monospace',
  }
  const btnStyle = {
    marginTop: '1rem', width: '100%', padding: '0.7rem',
    fontSize: '1rem', fontWeight: 600, borderRadius: 8,
    border: 'none', cursor: 'pointer',
    background: 'var(--color-primary)', color: '#fff',
  }

  if (step === 'enter') return (
    <div style={screenStyle}>
      <div style={cardStyle}>
        <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>🔒</div>
        <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.2rem' }}>Rechnungsablage</h2>
        <p style={{ margin: '0 0 0.5rem', color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>PIN eingeben</p>
        <form onSubmit={handleEnter}>
          <input
            type="password" inputMode="numeric" pattern="[0-9]*" autoFocus
            value={pin1} onChange={e => { setPin1(e.target.value); setError('') }}
            placeholder="••••" style={inputStyle}
          />
          {error && <p style={{ color: '#dc2626', fontSize: '0.82rem', margin: '0.5rem 0 0' }}>{error}</p>}
          <button type="submit" style={btnStyle}>Entsperren</button>
        </form>
      </div>
    </div>
  )

  return (
    <div style={screenStyle}>
      <div style={cardStyle}>
        <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>🔐</div>
        <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.2rem' }}>PIN einrichten</h2>
        <p style={{ margin: '0 0 0.5rem', color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
          {step === 'set1' ? 'Wähle einen PIN (mind. 4 Stellen)' : 'PIN zur Bestätigung wiederholen'}
        </p>
        <form onSubmit={handleSet}>
          <input
            type="password" inputMode="numeric" pattern="[0-9]*" autoFocus
            value={step === 'set1' ? pin1 : pin2}
            onChange={e => { step === 'set1' ? setPin1(e.target.value) : setPin2(e.target.value); setError('') }}
            placeholder="••••" style={inputStyle}
          />
          {error && <p style={{ color: '#dc2626', fontSize: '0.82rem', margin: '0.5rem 0 0' }}>{error}</p>}
          <button type="submit" style={btnStyle}>
            {step === 'set1' ? 'Weiter' : 'PIN speichern'}
          </button>
        </form>
      </div>
    </div>
  )
}

function Oberflaeche({ onLock }) {
  const { zuPruefen } = useData()
  const [nav, setNav] = useState(() => { const v = sessionStorage.getItem('startView'); sessionStorage.removeItem('startView'); return { view: v || 'uebersicht', params: {}, n: 0 } })
  const [theme, setTheme] = useState(() => loadTheme())
  const current = ALL_ITEMS.find(item => item.id === nav.view) || ALL_ITEMS[0]
  const CurrentComponent = current.component
  const go = (view, params = {}) => setNav((n) => ({ view, params, n: n.n + 1 }))

  function handleTheme(id) { applyTheme(id); setTheme(id) }

  const [neueVersion, setNeueVersion] = useState(() => !!window.__neueVersion)
  useEffect(() => { const f = () => setNeueVersion(true); window.addEventListener('neue-version', f); return () => window.removeEventListener('neue-version', f) }, [])

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-header">
          <h1 className="sidebar-title">Rechnungen</h1>
          <p className="sidebar-subtitle">nur auf deinen Geräten</p>
        </div>
        <nav className="sidebar-nav">
          {NAV_GROUPS.map(group => (
            <div key={group.label} className="nav-group">
              <div className="nav-group-label">{group.label}</div>
              {group.items.map(item => (
                <button
                  key={item.id}
                  className={`nav-item${nav.view === item.id ? ' active' : ''}`}
                  onClick={() => go(item.id)}
                  aria-current={nav.view === item.id ? 'page' : undefined}
                >
                  <span className="nav-icon">{item.icon}</span>
                  {item.label}
                  {item.zaehler && zuPruefen > 0 && <span className="nav-zahl">{zuPruefen}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-theme-picker">
            <span className="sidebar-theme-label">Farbe</span>
            {THEMES.map(t => (
              <button key={t.id} onClick={() => handleTheme(t.id)} title={t.label}
                className={`theme-dot${theme === t.id ? ' active' : ''}`} style={{ background: t.primary }} />
            ))}
          </div>
          <button className="print-btn" onClick={onLock} style={{ marginTop: '0.4rem', opacity: 0.75 }}>
            <span className="nav-icon">🔒</span>Sperren
          </button>
          <div className="version">Version {__VERSION__}</div>
        </div>
      </aside>

      <div className="main-content">
        <div className="content-area">
          {neueVersion && (
            <div className="banner banner-info">
              <span>Eine neue Version der App ist da.</span>
              <button onClick={() => { window.__updateSW?.(true); setTimeout(() => window.location.reload(), 1500) }}>Jetzt aktualisieren</button>
            </div>
          )}
          <h1 className="page-title">{current.icon} {current.label}</h1>
          <CurrentComponent key={nav.n} params={nav.params} onNavigate={go} />
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [unlocked, setUnlocked] = useState(() => sessionStorage.getItem('pin_ok') === '1')

  function handleLock() {
    sessionStorage.removeItem('pin_ok')
    setUnlocked(false)
  }

  if (!unlocked) return <PinScreen onUnlocked={() => setUnlocked(true)} />

  return (
    <ErrorBoundary>
      <DataProvider>
        <Oberflaeche onLock={handleLock} />
      </DataProvider>
    </ErrorBoundary>
  )
}
