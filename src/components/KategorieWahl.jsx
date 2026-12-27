import { useEffect, useMemo, useState } from 'react'
import { useData } from '../DataContext'
import { KATEGORIEN } from '../vorgaben'

// Feld „Steuerkategorie“ mit Wertehilfe: neue Werte einfach eintippen, ungenutzte mit ✕ aus der Liste nehmen
export default function KategorieWahl({ wert, onChange }) {
  const { rechnungen, regeln, settings, setSettings } = useData()
  const [text, setText] = useState(wert)
  const [offen, setOffen] = useState(false)
  useEffect(() => { setText(wert) }, [wert])
  const liste = settings.steuerKategorien || KATEGORIEN
  const benutzt = useMemo(() => new Set([...rechnungen, ...regeln].map((x) => x.steuerkategorie).filter(Boolean)), [rechnungen, regeln])
  const werte = useMemo(() => [...new Set([...liste, ...benutzt])].sort((a, b) => a.localeCompare(b, 'de')), [liste, benutzt])

  function uebernehmen(neu) {
    const t = neu.trim()
    const bekannt = werte.find((w) => w.toLowerCase() === t.toLowerCase())
    const v = bekannt || t
    if (v && !bekannt) setSettings({ ...settings, steuerKategorien: [...liste, v] })
    setText(v); setOffen(false)
    if (v !== wert) onChange(v)
  }

  return (
    <div className="kategorie-wahl">
      <div className="kategorie-zeile">
        <input value={text} aria-label="Steuerkategorie" placeholder="keine – wählen oder neu eingeben" onChange={(e) => setText(e.target.value)}
          onBlur={() => text.trim() !== wert && uebernehmen(text)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); uebernehmen(text) } }} />
        <button type="button" className="btn-secondary klein" aria-expanded={offen} onClick={() => setOffen(!offen)}>Auswahl {offen ? '▲' : '▼'}</button>
      </div>
      {offen && (
        <ul className="kategorie-liste">
          <li><button type="button" onClick={() => uebernehmen('')}>— keine —</button></li>
          {werte.map((w) => (
            <li key={w}>
              <button type="button" className={w === wert ? 'an' : ''} onClick={() => uebernehmen(w)}>{w}</button>
              {!benutzt.has(w) && <button type="button" className="weg" aria-label={`${w} aus der Liste entfernen`} onClick={() => setSettings({ ...settings, steuerKategorien: liste.filter((x) => x !== w) })}>✕</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
