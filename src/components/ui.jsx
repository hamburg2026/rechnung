import { bereich, zeitraumMonate, imZeitraum, zeitraumName } from '../zeitraum'
import { useState } from 'react'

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

// „1 Seite“ / „3 Seiten“; leer, solange unbekannt
export const seitenText = (n) => (n ? `${n} ${n === 1 ? 'Seite' : 'Seiten'}` : '')

export const fmtDatum = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '–')
export const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

const EUR = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
export const fmtBetrag = (b) => (b == null ? '–' : EUR.format(b))
// "1.234,56" / "1234,56" / "39.95" / "39,95 €" → Zahl; leer → null; ungültig → NaN
export function parseBetrag(s) {
  let t = String(s ?? '').replace(/[€\s]|EUR/gi, '')
  if (!t) return null
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN
}
export const betragText = (b) => (b == null ? '' : b.toFixed(2).replace('.', ','))

// Listen zeigen zunächst nur die ersten fünf Einträge: const [sichtbar, mehr] = useTop5(liste)
export function useTop5(liste, n = 5) {
  const [alle, setAlle] = useState(false)
  const knopf = liste.length > n
    ? <button type="button" className="link mehr" onClick={() => setAlle(!alle)} aria-expanded={alle}>{alle ? `▲ Nur Top ${n}` : `▼ Mehr anzeigen (${liste.length - n})`}</button>
    : null
  return [alle ? liste : liste.slice(0, n), knopf]
}

// Hashtag-Filter: mehrere wählbar, es zählt jede Rechnung mit mindestens einem davon
export const hatTag = (tags, wahl) => !wahl.length || tags.some((t) => wahl.some((w) => w.toLowerCase() === t.toLowerCase()))

// Eingeklappt stehen nur die gewählten Hashtags da; die ganze Liste öffnet sich bei Bedarf
export function TagFilter({ tags, wahl, onChange, leer = 'Alle' }) {
  const [offen, setOffen] = useState(false)
  const [suche, setSuche] = useState('')
  if (!tags.length) return null
  const namen = tags.map((t) => t.name ?? t)
  const an = (name) => wahl.some((w) => w.toLowerCase() === name.toLowerCase())
  const umschalten = (name) => onChange(an(name) ? wahl.filter((w) => w.toLowerCase() !== name.toLowerCase()) : [...wahl, name])
  const treffer = namen.filter((n) => n.toLowerCase().includes(suche.trim().replace(/^#/, '').toLowerCase()))
  return (
    <div className="tag-wahl" role="group" aria-label="Hashtags">
      <div className="tag-wahl-zeile">
        <button type="button" className="tag-wahl-knopf" aria-expanded={offen} onClick={() => { setOffen(!offen); setSuche('') }}>
          Hashtags{wahl.length ? ` (${wahl.length})` : ''} {offen ? '▲' : '▼'}
        </button>
        {wahl.length === 0 && <span className="small muted">{leer}</span>}
        {wahl.map((w) => (
          <button type="button" key={w} className="filter-chip an" onClick={() => umschalten(w)} aria-label={`#${w} abwählen`}>#{w} ✕</button>
        ))}
        {wahl.length > 1 && <button type="button" className="link small" onClick={() => onChange([])}>Auswahl leeren</button>}
      </div>
      {offen && (
        <div className="tag-wahl-liste">
          {namen.length > 8 && <input type="search" placeholder="Hashtag suchen …" aria-label="Hashtag suchen" value={suche} onChange={(e) => setSuche(e.target.value)} />}
          <div className="tag-wahl-raster">
            {treffer.map((n) => <label key={n}><input type="checkbox" checked={an(n)} onChange={() => umschalten(n)} /> <span>#{n}</span></label>)}
          </div>
          {!treffer.length && <p className="small muted">Kein passender Hashtag.</p>}
          <button type="button" className="tag-wahl-knopf" onClick={() => setOffen(false)}>Fertig</button>
        </div>
      )}
    </div>
  )
}

// Summen je Hashtag, größte zuerst
export function summenJeTag(rechnungen, tagsVon) {
  const m = new Map()
  for (const r of rechnungen) for (const t of tagsVon(r)) {
    const e = m.get(t.toLowerCase()) || { name: t, n: 0, summe: 0 }
    e.n++; e.summe += r.betrag || 0
    m.set(t.toLowerCase(), e)
  }
  return [...m.values()].sort((x, y) => y.summe - x.summe || y.n - x.n || x.name.localeCompare(y.name, 'de'))
}

export function TagTabelle({ zeilen, onWahl }) {
  const [sichtbar, mehr] = useTop5(zeilen)
  return (
    <>
      <table className="auswertung-tabelle">
        <thead><tr><th>Hashtag</th><th className="zahl">Anzahl</th><th className="zahl">Summe</th></tr></thead>
        <tbody>{sichtbar.map((t) => (
          <tr key={t.name} className="klickbar" onClick={() => onWahl(t.name)}>
            <td>#{t.name}</td><td className="zahl">{t.n}</td><td className="zahl"><strong>{fmtBetrag(t.summe)}</strong></td>
          </tr>
        ))}</tbody>
      </table>
      {mehr}
      <p className="small muted">Eine Rechnung mit mehreren Hashtags zählt bei jedem mit.</p>
    </>
  )
}

export { zeitraumMonate, imZeitraum, zeitraumName }

export function ZeitraumWahl({ wert, jahre, onChange }) {
  const b = bereich(wert)
  // Auswahl „von–bis“: alle Jahre vom ältesten Beleg bis heute, auch solche ohne Rechnungen
  const jetzt = new Date().getFullYear()
  const erstes = Math.min(jetzt, ...jahre.map(Number))
  const letztes = Math.max(jetzt, ...jahre.map(Number))
  const alle = Array.from({ length: letztes - erstes + 1 }, (_, i) => String(letztes - i))
  return (
    <span className="zeitraum-wahl">
      <select aria-label="Zeitraum" value={b ? 'eigen' : wert} onChange={(e) => onChange(e.target.value === 'eigen' ? `${erstes}:${letztes}` : e.target.value)}>
        <option value="">Alle Jahre</option>
        <option value="12m">Letzte 12 Monate</option>
        <option value="24m">Letzte 2 Jahre</option>
        <option value="eigen">Von – bis …</option>
        {jahre.map((j) => <option key={j}>{j}</option>)}
      </select>
      {b && (
        <>
          <select aria-label="Von Jahr" value={b[0]} onChange={(e) => onChange(`${e.target.value}:${b[1] < e.target.value ? e.target.value : b[1]}`)}>{alle.map((j) => <option key={j}>{j}</option>)}</select>
          <span>bis</span>
          <select aria-label="Bis Jahr" value={b[1]} onChange={(e) => onChange(`${b[0] > e.target.value ? e.target.value : b[0]}:${e.target.value}`)}>{alle.map((j) => <option key={j}>{j}</option>)}</select>
        </>
      )}
    </span>
  )
}
