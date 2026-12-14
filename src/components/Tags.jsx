import { useRef, useState } from 'react'

// Tags normalisieren: getrimmt, ohne führendes #, ohne Doppelte (Groß/Klein egal)
export function tagsBereinigen(liste) {
  const out = []
  for (let t of liste || []) {
    t = String(t).trim().replace(/^#+/, '').replace(/\s+/g, ' ')
    if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t.slice(0, 40))
  }
  return out
}

// Tags einer Rechnung = geerbte Tags des Rechnungsstellers (ohne an der Rechnung entfernte) + eigene
export function effektiveTags(r, regelTags = []) {
  const aus = new Set((r.tagsAus || []).map((t) => t.toLowerCase()))
  return tagsBereinigen([...regelTags.filter((t) => !aus.has(t.toLowerCase())), ...(r.tags || [])])
}

// Neue Tag-Liste einer Rechnung in eigene Tags und entfernte geerbte Tags zerlegen
export function tagsZerlegen(liste, regelTags = []) {
  const neu = tagsBereinigen(liste)
  const lower = new Set(neu.map((t) => t.toLowerCase()))
  const geerbt = new Set(regelTags.map((t) => t.toLowerCase()))
  return {
    tags: neu.filter((t) => !geerbt.has(t.toLowerCase())),
    tagsAus: regelTags.filter((t) => !lower.has(t.toLowerCase())).map((t) => t.toLowerCase()),
  }
}

export function alleTags(rechnungen, tagsVon = (r) => r.tags || [], regeln = []) {
  const m = new Map()
  for (const t of regeln.flatMap((r) => r.tags || [])) { const k = t.toLowerCase(); if (!m.has(k)) m.set(k, { name: t, n: 0 }) }
  for (const r of rechnungen) for (const t of tagsVon(r)) {
    const k = t.toLowerCase()
    m.set(k, { name: m.get(k)?.name || t, n: (m.get(k)?.n || 0) + 1 })
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

export const TagChips = ({ tags, klein }) => (tags?.length ? (
  <span className="tag-chips">{tags.map((t) => <span key={t} className={`tag-chip${klein ? ' klein' : ''}`}>#{t}</span>)}</span>
) : null)

// geerbt: Tags, die vom Rechnungssteller kommen (werden markiert)

export function TagEingabe({ tags, vorschlaege, onChange, geerbt = [], platzhalter }) {
  const istGeerbt = (t) => geerbt.some((g) => g.toLowerCase() === t.toLowerCase())
  const [eingabe, setEingabe] = useState('')
  const ref = useRef(null)
  // vorhandene Schreibweise übernehmen („steuer 2026“ → „Steuer 2026“)
  const kanonisch = (x) => vorschlaege.find((v) => v.toLowerCase() === x.trim().replace(/^#+/, '').toLowerCase()) || x
  const dazu = (t) => { const neu = tagsBereinigen([...(tags || []), ...String(t).split(',').map(kanonisch)]); setEingabe(''); if (neu.length !== (tags || []).length) onChange(neu) }
  const offen = vorschlaege.filter((v) => !(tags || []).some((t) => t.toLowerCase() === v.toLowerCase()))
  // alle vorhandenen Tags anzeigen; beim Tippen auf passende einschränken
  const filter = eingabe.trim().replace(/^#+/, '').toLowerCase()
  const sichtbar = filter ? offen.filter((v) => v.toLowerCase().includes(filter)) : offen
  return (
    <div>
      <div className="tags" onClick={() => ref.current?.focus()}>
        {(tags || []).map((t) => (
          <span key={t} className={`tag tag-gruen${istGeerbt(t) ? ' geerbt' : ''}`} title={istGeerbt(t) ? 'vom Rechnungssteller geerbt – hier entfernen gilt nur für diese Rechnung' : undefined}>#{t}<button type="button" aria-label={`${t} entfernen`} onClick={() => onChange(tags.filter((x) => x !== t))}>✕</button></span>
        ))}
        <input ref={ref} value={eingabe} list="tag-vorschlaege" placeholder={tags?.length ? '' : (platzhalter || 'Tag eingeben, Enter – z. B. Steuer 2026')}
          onChange={(e) => setEingabe(e.target.value)}
          onBlur={() => eingabe.trim() && dazu(eingabe)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); dazu(eingabe) }
            else if (e.key === 'Backspace' && !eingabe && tags?.length) onChange(tags.slice(0, -1))
          }} />
        <datalist id="tag-vorschlaege">{offen.map((v) => <option key={v} value={v} />)}</datalist>
      </div>
      {sichtbar.length > 0 && (
        <div className="vorschlaege" style={{ marginTop: '.4rem' }}>
          {sichtbar.map((v) => <button key={v} type="button" className="vorschlag" onClick={() => dazu(v)}>+ #{v}</button>)}
        </div>
      )}
    </div>
  )
}
