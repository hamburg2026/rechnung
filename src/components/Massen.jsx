import { useMemo, useState } from 'react'
import { useData } from '../DataContext'
import { alleTags, tagsZerlegen } from './Tags'
import { aenderung } from '../massen'
import { fmtBetrag, fmtDatum } from './ui'
import KategorieWahl from './KategorieWahl'
import Detail from './Detail'
import SortKopf from './SortKopf'
import { sortiere } from '../sortieren'

const ARTEN = { kategorie: 'Steuerkategorie setzen', tagDazu: 'Hashtag hinzufügen', tagWeg: 'Hashtag entfernen', kommentar: 'Kommentar setzen' }
const OHNE = '—' // Filter „ohne Steuerkategorie“

export default function Massen() {
  const { rechnungen, regeln, setRechnungen, tagsVon, regelVon, kategorieVon, kommentarVon, seitenVon } = useData()
  const [filter, setFilter] = useState({ jahr: '', steller: '', tag: '', kategorie: '', suche: '' })
  const [ids, setIds] = useState(() => new Set())
  const [art, setArt] = useState('kategorie')
  const [wert, setWert] = useState('')
  const [rueck, setRueck] = useState(null) // Stand vor der letzten Änderung
  const [meldung, setMeldung] = useState(null)
  const [detail, setDetail] = useState(null)
  const [sort, setSort] = useState({ spalte: 'datum', auf: false })

  const sortiert = useMemo(() => rechnungen.filter((r) => r.status === 'sortiert'), [rechnungen])
  const jahre = useMemo(() => [...new Set(sortiert.map((r) => r.datum.slice(0, 4)))].sort().reverse(), [sortiert])
  const stellerListe = useMemo(() => [...new Set(sortiert.map((r) => r.aussteller))].sort((a, b) => a.localeCompare(b, 'de')), [sortiert])
  const tags = useMemo(() => alleTags(rechnungen, tagsVon, regeln).map((t) => t.name), [rechnungen, tagsVon, regeln])
  const kategorien = useMemo(() => [...new Set(sortiert.map(kategorieVon).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')), [sortiert, kategorieVon])

  const q = filter.suche.trim().toLowerCase()
  const spalten = {
    datum: (r) => r.datum, seiten: seitenVon, aussteller: (r) => r.aussteller, betrag: (r) => r.betrag,
    kategorie: kategorieVon, hashtags: (r) => tagsVon(r).join(' '), kommentar: kommentarVon,
  }
  const kopf = { sort, onSort: setSort }
  const treffer = sortiert.filter((r) => (!filter.jahr || r.datum.startsWith(filter.jahr))
    && (!filter.steller || r.aussteller === filter.steller)
    && (!filter.tag || tagsVon(r).some((t) => t.toLowerCase() === filter.tag.toLowerCase()))
    && (!filter.kategorie || (filter.kategorie === OHNE ? !kategorieVon(r) : kategorieVon(r) === filter.kategorie))
    && (!q || `${r.aussteller} ${r.dateiname} ${kommentarVon(r)}`.toLowerCase().includes(q)))
  const liste = sortiere(treffer, spalten[sort.spalte], sort.auf)
  // geändert wird nur, was angekreuzt UND zu sehen ist
  const gewaehlt = liste.filter((r) => ids.has(r.id))
  const alle = liste.length > 0 && gewaehlt.length === liste.length

  const setz = (k) => (e) => setFilter({ ...filter, [k]: e.target.value })
  const waehle = (id) => setIds((alt) => { const n = new Set(alt); if (!n.delete(id)) n.add(id); return n })
  const istTag = art === 'tagDazu' || art === 'tagWeg'

  function anwenden() {
    const patches = new Map()
    for (const r of gewaehlt) {
      const p = aenderung(r, { art, wert }, { regel: regelVon(r.aussteller), tags: tagsVon(r), zerlege: tagsZerlegen })
      if (p) patches.set(r.id, p)
    }
    if (!patches.size) return setMeldung('Nichts zu ändern – die Auswahl hat diesen Stand schon.')
    const was = `${ARTEN[art]}: ${wert.trim() || '(leer – wird entfernt)'}`
    if (!confirm(`${was}\n\nBei ${patches.size} Rechnung(en) ändern?`)) return
    setRueck(new Map(gewaehlt.filter((r) => patches.has(r.id)).map((r) => [r.id, Object.fromEntries(Object.keys(patches.get(r.id)).map((k) => [k, r[k]]))])))
    setRechnungen((l) => l.map((r) => (patches.has(r.id) ? { ...r, ...patches.get(r.id) } : r)))
    setMeldung(`${patches.size} Rechnung(en) geändert.`)
  }

  function rueckgaengig() {
    setRechnungen((l) => l.map((r) => (rueck.has(r.id) ? { ...r, ...rueck.get(r.id) } : r)))
    setMeldung(`Änderung bei ${rueck.size} Rechnung(en) zurückgenommen.`)
    setRueck(null)
  }

  return (
    <div className="steuer massen">
      <div className="steuer-leiste filter">
        <label>Jahr<select value={filter.jahr} onChange={setz('jahr')}><option value="">Alle</option>{jahre.map((j) => <option key={j}>{j}</option>)}</select></label>
        <label>Rechnungssteller<select value={filter.steller} onChange={setz('steller')}><option value="">Alle</option>{stellerListe.map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>Hashtag<select value={filter.tag} onChange={setz('tag')}><option value="">Alle</option>{tags.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label>Steuerkategorie<select value={filter.kategorie} onChange={setz('kategorie')}><option value="">Alle</option><option value={OHNE}>ohne</option>{kategorien.map((k) => <option key={k}>{k}</option>)}</select></label>
        <label>Suchen<input type="search" value={filter.suche} onChange={setz('suche')} placeholder="Name, Datei, Kommentar" /></label>
      </div>

      <div className="steuer-leiste aktion">
        <strong>{gewaehlt.length} von {liste.length} angekreuzt</strong>
        <label>Änderung<select value={art} onChange={(e) => { setArt(e.target.value); setWert('') }}>{Object.entries(ARTEN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <div className="massen-wert">
          {art === 'kategorie' ? <><span>Neuer Wert (leer = entfernen)</span><KategorieWahl wert={wert} onChange={setWert} /></>
            : <label>{istTag ? 'Hashtag' : 'Kommentar (leer = entfernen)'}<input value={wert} onChange={(e) => setWert(e.target.value)} list={istTag ? 'massen-tags' : undefined} /></label>}
          <datalist id="massen-tags">{tags.map((t) => <option key={t} value={t} />)}</datalist>
        </div>
        <div className="steuer-knoepfe">
          <button onClick={anwenden} disabled={!gewaehlt.length || (istTag && !wert.trim())}>Anwenden</button>
          <button onClick={rueckgaengig} disabled={!rueck}>Rückgängig</button>
        </div>
      </div>

      {meldung && <p className="steuer-meldung" role="status">{meldung}</p>}

      <div className="steuer-blatt">
        <table className="massen-tabelle">
          <thead><tr>
            <th className="wahl"><input type="checkbox" className="kasten" checked={alle} onChange={() => setIds(alle ? new Set() : new Set(liste.map((r) => r.id)))} aria-label="Alle ankreuzen" /></th>
            <SortKopf spalte="datum" {...kopf}>Datum</SortKopf><SortKopf spalte="seiten" className="zahl" {...kopf}>Seiten</SortKopf><SortKopf spalte="aussteller" {...kopf}>Rechnungssteller</SortKopf>
            <SortKopf spalte="betrag" className="zahl" {...kopf}>Betrag</SortKopf><SortKopf spalte="kategorie" {...kopf}>Steuerkategorie</SortKopf>
            <SortKopf spalte="hashtags" {...kopf}>Hashtags</SortKopf><SortKopf spalte="kommentar" {...kopf}>Kommentar</SortKopf>
          </tr></thead>
          <tbody>
            {liste.map((r) => (
              <tr key={r.id} className="klickbar" onClick={() => setDetail(r.id)}>
                <td className="wahl" onClick={(e) => e.stopPropagation()}><label><input type="checkbox" className="kasten" checked={ids.has(r.id)} onChange={() => waehle(r.id)} aria-label={`${r.aussteller} ${fmtDatum(r.datum)} ankreuzen`} /></label></td>
                <td className="fest">{fmtDatum(r.datum)}</td><td className="zahl">{seitenVon(r) || ''}</td><td>{r.aussteller}</td><td className="zahl">{r.betrag == null ? '–' : fmtBetrag(r.betrag)}</td>
                <td>{kategorieVon(r)}</td><td>{tagsVon(r).map((t) => `#${t}`).join(' ')}</td><td>{kommentarVon(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!liste.length && <p className="fussnote">Keine Rechnungen für diesen Filter.</p>}
      </div>
      {detail && <Detail id={detail} onClose={() => setDetail(null)} />}
    </div>
  )
}
