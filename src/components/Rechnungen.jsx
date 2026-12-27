import { useMemo, useState } from 'react'
import { useData } from '../DataContext'
import { useAktionen } from '../aktionen'
import { groesse } from '../daten'
import { Ava, Empty, fmtDatum, fmtBetrag, MONATE, seitenText } from './ui'
import Detail from './Detail'
import { TagChips, alleTags } from './Tags'

const merk = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch { return null } }
const jahrVon = (r) => r.datum?.slice(0, 4) || null

// Baum: Jahr → Rechnungssteller oder Rechnungssteller → Jahr
function Baum({ liste, art, wahl, onWahl }) {
  const knoten = useMemo(() => {
    const m = new Map()
    for (const r of liste) {
      if (r.status !== 'sortiert') continue
      const [a, b] = art === 'jahr' ? [jahrVon(r), r.aussteller] : [r.aussteller, jahrVon(r)]
      if (!m.has(a)) m.set(a, new Map())
      m.get(a).set(b, (m.get(a).get(b) || 0) + 1)
    }
    const sortA = art === 'jahr' ? (x, y) => y[0].localeCompare(x[0]) : (x, y) => x[0].localeCompare(y[0], 'de')
    const sortB = art === 'jahr' ? (x, y) => x[0].localeCompare(y[0], 'de') : (x, y) => y[0].localeCompare(x[0])
    return [...m.entries()].sort(sortA).map(([k, sub]) => ({ k, n: [...sub.values()].reduce((s, x) => s + x, 0), kinder: [...sub.entries()].sort(sortB) }))
  }, [liste, art])
  const [offen, setOffen] = useState(() => new Set())
  const istGewaehlt = (a, b) => (art === 'jahr' ? wahl.jahr === a && wahl.aussteller === b : wahl.aussteller === a && wahl.jahr === b)
  const waehle = (a, b) => onWahl(art === 'jahr' ? { jahr: a, aussteller: b } : { aussteller: a, jahr: b })
  if (!knoten.length) return <p className="small muted">Noch nichts abgelegt.</p>
  return (
    <div className="baum">
      {knoten.map(({ k, n, kinder }) => {
        const auf = offen.has(k) || (art === 'jahr' ? wahl.jahr === k : wahl.aussteller === k)
        return (
          <div key={k}>
            <button className={`baum-eintrag${istGewaehlt(k, null) ? ' aktiv' : ''}`} onClick={() => { waehle(k, null); setOffen((s) => new Set(s).add(k)) }}>
              <span className={`pfeil${auf ? ' auf' : ''}`} onClick={(e) => { e.stopPropagation(); setOffen((s) => { const t = new Set(s); auf ? t.delete(k) : t.add(k); return t }) }}>▶</span>
              <span className="baum-name">{k}</span><span className="baum-zahl">{n}</span>
            </button>
            {auf && <div className="baum-kinder">{kinder.map(([b, m]) => (
              <button key={b} className={`baum-eintrag${istGewaehlt(k, b) ? ' aktiv' : ''}`} onClick={() => waehle(k, b)}>
                <span className="baum-name">{b}</span><span className="baum-zahl">{m}</span>
              </button>))}</div>}
          </div>
        )
      })}
    </div>
  )
}

export default function Rechnungen({ params = {}, nurPruefen = false }) {
  const { rechnungen, texte, zuPruefen, tagsVon, regeln, seitenVon } = useData()
  const { erneutPruefen } = useAktionen()
  const [wahl, setWahl] = useState({ jahr: params.jahr || null, aussteller: params.aussteller || null, tag: params.tag || null, ohneBetrag: !!params.ohneBetrag })
  const [suche, setSuche] = useState('')
  const [gruppe, setGruppe] = useState(() => merk('listeGruppe') || 'monat')
  const [offen, setOffen] = useState(params.id || null)
  const [pruefStatus, setPruefStatus] = useState(null)

  const basis = useMemo(() => rechnungen.filter((r) => (nurPruefen ? r.status === 'pruefen' : true)), [rechnungen, nurPruefen])
  const jahre = useMemo(() => [...new Set(basis.map(jahrVon).filter(Boolean))].sort().reverse(), [basis])
  const tags = useMemo(() => alleTags(basis, tagsVon, nurPruefen ? [] : regeln).filter((t) => t.n > 0), [basis, tagsVon, regeln, nurPruefen])
  const aussteller = useMemo(() => [...new Set(basis.map((r) => r.aussteller).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')), [basis])

  const liste = useMemo(() => {
    const q = suche.trim().toLowerCase()
    let l = basis.filter((r) => (!wahl.jahr || jahrVon(r) === wahl.jahr) && (!wahl.aussteller || r.aussteller === wahl.aussteller)
      && (!wahl.tag || tagsVon(r).some((t) => t.toLowerCase() === wahl.tag.toLowerCase()))
      && (!wahl.ohneBetrag || r.betrag == null))
    if (q.startsWith('#')) {
      // #tag sucht nur in den Tags
      const t = q.slice(1)
      l = l.filter((r) => tagsVon(r).some((x) => x.toLowerCase().includes(t)))
    } else if (q) {
      l = l.filter((r) => [r.aussteller, r.dateiname, fmtDatum(r.datum), r.datum, ...tagsVon(r)].some((x) => x && x.toLowerCase().includes(q)) || (texte.get(r.id) || '').toLowerCase().includes(q))
    }
    const nachA = gruppe === 'aussteller' && !wahl.aussteller
    return l.sort(nachA
      ? (a, b) => (a.aussteller ? 0 : 1) - (b.aussteller ? 0 : 1) || (a.aussteller || '').localeCompare(b.aussteller || '', 'de') || (b.datum || '').localeCompare(a.datum || '')
      : (a, b) => (b.datum || '0').localeCompare(a.datum || '0') || (b.hinzugefuegt || 0) - (a.hinzugefuegt || 0))
  }, [basis, wahl, suche, texte, gruppe, tagsVon])

  const gruppeVon = (r) => (gruppe === 'aussteller' && !wahl.aussteller
    ? r.aussteller || 'Ohne Rechnungssteller'
    : r.datum ? `${MONATE[+r.datum.slice(5, 7) - 1]} ${r.datum.slice(0, 4)}` : 'Ohne Datum')

  const titel = nurPruefen ? 'Zu prüfen' : [wahl.aussteller, wahl.jahr, wahl.tag && `#${wahl.tag}`, wahl.ohneBetrag && 'ohne Betrag'].filter(Boolean).join(' · ') || 'Alle Rechnungen'
  const summe = (l) => l.reduce((s, r) => s + (r.betrag || 0), 0)
  const gruppenSumme = useMemo(() => {
    const m = new Map()
    for (const r of liste) { const g = gruppeVon(r); m.set(g, (m.get(g) || 0) + (r.betrag || 0)) }
    return m
  }, [liste, gruppe, wahl.aussteller]) // eslint-disable-line react-hooks/exhaustive-deps
  let letzte = null

  return (
    <div className={nurPruefen ? '' : 'ablage-layout'}>
      {!nurPruefen && (
        <aside className="ablage-baum module">
          <div className="baum-titel">Rechnungssteller</div>
          <button className={`baum-eintrag${!wahl.jahr && !wahl.aussteller && !wahl.tag ? ' aktiv' : ''}`} onClick={() => setWahl({ jahr: null, aussteller: null, tag: null })}>
            <span className="baum-name">Alle Rechnungen</span><span className="baum-zahl">{basis.length}</span>
          </button>
          <Baum liste={basis} art="aussteller" wahl={wahl} onWahl={(w) => setWahl({ ...w, tag: null })} />
          {tags.length > 0 && <>
            <div className="baum-titel" style={{ marginTop: '1rem' }}>Tags</div>
            {tags.map((t) => (
              <button key={t.name} className={`baum-eintrag${wahl.tag?.toLowerCase() === t.name.toLowerCase() ? ' aktiv' : ''}`} onClick={() => setWahl({ jahr: null, aussteller: null, tag: t.name })}>
                <span className="baum-name">#{t.name}</span><span className="baum-zahl">{t.n}</span>
              </button>
            ))}
          </>}
        </aside>
      )}

      <div className="module ablage-liste">
        {nurPruefen && (
          <div className="banner">
            <span>{pruefStatus || 'Hier landen Rechnungen, bei denen Datum oder Rechnungssteller nicht eindeutig erkannt wurde. Öffnen, eintragen oder eine Regel anlegen.'}</span>
            {zuPruefen > 0 && <button disabled={pruefStatus?.startsWith('Prüfe')} onClick={async () => { const r = await erneutPruefen(setPruefStatus); setPruefStatus(`Fertig: ${r.sortiert} von ${r.geprueft} jetzt abgelegt.`) }}>↻ Mit aktuellen Regeln erneut prüfen</button>}
          </div>
        )}
        <div className="liste-kopf">
          <h2>{titel} <span className="small muted">{liste.length}{summe(liste) > 0 ? ` · ${fmtBetrag(summe(liste))}` : ''}</span>
            {wahl.ohneBetrag && <button className="link small" style={{ marginLeft: '.5rem' }} onClick={() => setWahl({ ...wahl, ohneBetrag: false })}>Filter aufheben</button>}</h2>
          <input className="suchfeld" type="search" placeholder="Suchen – auch im Text oder #Tag" value={suche} onChange={(e) => setSuche(e.target.value)} />
        </div>
        {!nurPruefen && (
          <div className="filter-mobil">
            <select value={wahl.jahr || ''} onChange={(e) => setWahl({ ...wahl, jahr: e.target.value || null })}>
              <option value="">Alle Jahre</option>{jahre.map((j) => <option key={j}>{j}</option>)}
            </select>
            <select value={wahl.aussteller || ''} onChange={(e) => setWahl({ ...wahl, aussteller: e.target.value || null })}>
              <option value="">Alle Rechnungssteller</option>{aussteller.map((a) => <option key={a}>{a}</option>)}
            </select>
            {tags.length > 0 && <select value={wahl.tag || ''} onChange={(e) => setWahl({ ...wahl, tag: e.target.value || null })}>
              <option value="">Alle Tags</option>{tags.map((t) => <option key={t.name} value={t.name}>#{t.name}</option>)}
            </select>}
          </div>
        )}
        {!nurPruefen && !wahl.aussteller && (
          <div className="seg-mini rechts">
            {[['monat', 'Nach Monat'], ['aussteller', 'Nach Rechnungssteller']].map(([k, l]) => (
              <button key={k} className={gruppe === k ? 'an' : ''} onClick={() => { setGruppe(k); merk('listeGruppe', k) }}>{l}</button>
            ))}
          </div>
        )}
        {liste.length === 0 ? <Empty>{suche ? `Keine Treffer für „${suche}“.` : nurPruefen ? 'Nichts zu prüfen – alles abgelegt. 🎉' : 'Keine Rechnungen. Über „Hinzufügen“ geht es los.'}</Empty> : (
          <div className="zeilen">
            {liste.map((r) => {
              const g = gruppeVon(r), kopf = g !== letzte ? (letzte = g) : null
              return (
                <div key={r.id}>
                  {kopf && <div className="gruppe"><span>{kopf}</span>{gruppenSumme.get(kopf) > 0 && <span className="gruppe-summe">{fmtBetrag(gruppenSumme.get(kopf))}</span>}</div>}
                  <button className={`zeile${offen === r.id ? ' aktiv' : ''}`} onClick={() => setOffen(r.id)}>
                    <Ava name={r.aussteller} status={r.status} />
                    <span className="zeile-text">
                      <strong className="ellipsis">{r.aussteller || r.dateiname}{r.status === 'pruefen' && <span className="badge badge-warn">zu prüfen</span>}</strong>
                      <span className="small muted ellipsis">{r.status === 'pruefen' ? r.hinweis : r.dateiname}</span>
                      <TagChips tags={tagsVon(r)} klein />
                    </span>
                    <span className="zeile-datum">{fmtDatum(r.datum)}<span className={`zeile-betrag${r.betrag == null ? ' leer' : ''}`}>{r.betrag == null ? 'kein Betrag' : fmtBetrag(r.betrag)}</span></span>
                    <span className="zeile-groesse small muted">{seitenText(seitenVon(r))}<br />{groesse(r.groesse)}</span>
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
      {offen && <Detail id={offen} onClose={() => setOffen(null)} />}
    </div>
  )
}
