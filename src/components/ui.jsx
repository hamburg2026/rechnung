export function Field({ label, hint, children, wide }) {
  return (
    <label className={`field${wide ? ' field-wide' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export const Empty = ({ children }) => <p className="empty">{children}</p>
export const RecCard = ({ level, children }) => <div className={`rec rec-${level}`}>{children}</div>

export function Stat({ label, value, sub, onClick, accent }) {
  return (
    <div className={`stat-card${onClick ? ' klickbar' : ''}`} onClick={onClick} role={onClick ? 'button' : undefined}>
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={accent ? { color: accent } : undefined}>{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

export function Modal({ titel, children, onClose, breit }) {
  return (
    <div className="modal-schleier" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
      <div className={`modal${breit ? ' modal-breit' : ''}`} role="dialog" aria-label={titel}>
        <div className="modal-kopf"><h3>{titel}</h3>{onClose && <button className="btn-ghost" onClick={onClose} aria-label="Schließen">✕</button>}</div>
        <div className="modal-inhalt">{children}</div>
      </div>
    </div>
  )
}

const farbe = (name) => { let h = 0; for (const c of name || '?') h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 42% 44%)` }
export function Ava({ name, status }) {
  if (status === 'pruefen') return <span className="ava" style={{ background: '#d08a1c' }}>?</span>
  return <span className="ava" style={{ background: farbe(name) }}>{(name || '?')[0].toUpperCase()}</span>
}

export const fmtDatum = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '–')
export const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
