import { useEffect, useMemo, useRef, useState } from 'react'
import { useData } from '../DataContext'
import { useAktionen } from '../aktionen'
import { alleTags } from './Tags'
import { Stat, Empty, RecCard, Field, fmtBetrag, fmtDatum, MONATE } from './ui'

const MON_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

function csvHerunterladen(liste, tagsVon) {
  const feld = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const zeilen = [['Rechnungsdatum', 'Rechnungssteller', 'Betrag (EUR)', 'Tags', 'Status', 'Datei'].join(';')]
  for (const r of liste) {
    zeilen.push([fmtDatum(r.datum === null ? null : r.datum), r.aussteller || '', r.betrag == null ? '' : r.betrag.toFixed(2).replace('.', ','),
      tagsVon(r).join(', '), r.status === 'sortiert' ? 'abgelegt' : 'zu prüfen', r.dateiname].map(feld).join(';'))
  }
  const blob = new Blob(['﻿' + zeilen.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = `Rechnungen-Auswertung-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export default function Auswertung({ onNavigate }) {
  const { rechnungen, texte, tagsVon, regeln } = useData()
  const { betraegeNachtragen, betraegeErmitteln } = useAktionen()
  const [lauf, setLauf] = useState(null)
  const abbruch = useRef(false)
  const ohneGesamt = rechnungen.filter((r) => r.betrag == null && r.betragQuelle !== 'manuell').length
  async function ermitteln() {
    abbruch.current = false
    setLauf({ text: 'Starte …' })
    const e = await betraegeErmitteln((t) => setLauf({ text: t }), abbruch)
    setLauf({ fertig: true, text: `Fertig: bei ${e.gefunden} von ${e.geprueft} Rechnungen einen Betrag gefunden.${e.geprueft - e.gefunden > 0 ? ' Bei den übrigen steht kein erkennbarer Gesamtbetrag im Text – bitte in der Rechnung eintragen.' : ''}` })
  }
  const jahre = useMemo(() => [...new Set(rechnungen.filter((r) => r.datum).map((r) => r.datum.slice(0, 4)))].sort().reverse(), [rechnungen])
  const [jahr, setJahr] = useState(() => jahre[0] || '')
  const [tag, setTag] = useState('')
  const tags = useMemo(() => alleTags(rechnungen, tagsVon, regeln).filter((t) => t.n > 0), [rechnungen, tagsVon, regeln])

  // Ältere Rechnungen ohne ermittelten Betrag einmalig aus dem gespeicherten Text nachtragen
  const offen = rechnungen.filter((r) => r.betrag === undefined && texte.has(r.id)).length
  useEffect(() => { if (offen > 0) betraegeNachtragen() }, [offen, betraegeNachtragen])

  const auswahl = useMemo(() => rechnungen.filter((r) => r.status === 'sortiert'
    && (!jahr || r.datum.startsWith(jahr))
    && (!tag || tagsVon(r).some((t) => t.toLowerCase() === tag.toLowerCase()))), [rechnungen, jahr, tag, tagsVon])

  const a = useMemo(() => {
    const mit = auswahl.filter((r) => r.betrag != null)
    const summe = mit.reduce((s, r) => s + r.betrag, 0)
    // Verlauf: je Monat (ein Jahr gewählt) oder je Jahr (alle Jahre)
    const verlauf = jahr
      ? MON_KURZ.map((m, i) => { const k = `${jahr}-${String(i + 1).padStart(2, '0')}`; return { k: m, titel: `${MONATE[i]} ${jahr}`, v: mit.filter((r) => r.datum.startsWith(k)).reduce((s, r) => s + r.betrag, 0) } })
      : [...new Set(mit.map((r) => r.datum.slice(0, 4)))].sort().map((j) => ({ k: j, titel: j, v: mit.filter((r) => r.datum.startsWith(j)).reduce((s, r) => s + r.betrag, 0), jahr: j }))
    const jeA = new Map()
    for (const r of auswahl) {
      const e = jeA.get(r.aussteller) || { name: r.aussteller, n: 0, summe: 0, ohne: 0 }
      e.n++; if (r.betrag != null) e.summe += r.betrag; else e.ohne++
      jeA.set(r.aussteller, e)
    }
    const jeT = new Map()
    for (const r of mit) for (const t of tagsVon(r)) { const e = jeT.get(t.toLowerCase()) || { name: t, n: 0, summe: 0 }; e.n++; e.summe += r.betrag; jeT.set(t.toLowerCase(), e) }
    const monate = jahr ? new Set(mit.map((r) => r.datum.slice(0, 7))).size : 0
    return {
      summe, anzahl: auswahl.length, mitBetrag: mit.length, ohne: auswahl.length - mit.length,
      schnitt: mit.length ? summe / mit.length : 0, proMonat: monate ? summe / monate : 0,
      verlauf, aussteller: [...jeA.values()].sort((x, y) => y.summe - x.summe || x.name.localeCompare(y.name, 'de')),
      tags: [...jeT.values()].sort((x, y) => y.summe - x.summe),
      groesste: [...mit].sort((x, y) => y.betrag - x.betrag).slice(0, 5),
    }
  }, [auswahl, jahr, tagsVon])
  const maxV = Math.max(1, ...a.verlauf.map((x) => x.v))
  const maxA = Math.max(1, ...a.aussteller.map((x) => x.summe))

  if (!rechnungen.length) return <div className="module"><Empty>Noch keine Rechnungen – über „Hinzufügen“ geht es los.</Empty></div>

  return (
    <>
      <div className="module">
        <div className="filterzeile">
          <Field label="Zeitraum">
            <select value={jahr} onChange={(e) => setJahr(e.target.value)}>
              <option value="">Alle Jahre</option>{jahre.map((j) => <option key={j}>{j}</option>)}
            </select>
          </Field>
          {tags.length > 0 && (
            <Field label="Tag">
              <select value={tag} onChange={(e) => setTag(e.target.value)}>
                <option value="">Alle</option>{tags.map((t) => <option key={t.name} value={t.name}>#{t.name}</option>)}
              </select>
            </Field>
          )}
          <button className="btn-secondary" style={{ marginLeft: 'auto' }} onClick={() => csvHerunterladen([...auswahl].sort((x, y) => x.datum.localeCompare(y.datum)), tagsVon)}>⬇︎ Als CSV (Excel/Numbers)</button>
        </div>
        <div className="dashboard-grid">
          <Stat label={`Summe ${jahr || 'gesamt'}${tag ? ` · #${tag}` : ''}`} value={fmtBetrag(a.summe)} sub={`${a.mitBetrag} Rechnungen mit Betrag`} />
          <Stat label="Durchschnitt je Rechnung" value={fmtBetrag(a.schnitt)} />
          {jahr ? <Stat label="Durchschnitt je Monat" value={fmtBetrag(a.proMonat)} sub="über Monate mit Rechnungen" /> : <Stat label="Rechnungssteller" value={a.aussteller.length} />}
          <Stat label="Ohne Betrag" value={a.ohne} accent={a.ohne ? '#b45309' : undefined}
            sub={a.ohne ? 'antippen zum Nachtragen' : 'alle erfasst'} onClick={a.ohne ? () => onNavigate('rechnungen', { ohneBetrag: true, jahr: jahr || undefined }) : undefined} />
        </div>
        {(ohneGesamt > 0 || lauf) && (
          <div className="banner">
            <span>{lauf ? <>{!lauf.fertig && '⏳ '}{lauf.text}</> : <><strong>{ohneGesamt}</strong> {ohneGesamt === 1 ? 'Rechnung hat' : 'Rechnungen haben'} noch keinen Betrag. Meist sind das Scans, deren Text noch nicht gelesen wurde. Die App kann sie jetzt mit Texterkennung lesen (dauert einige Sekunden je Rechnung, alles auf diesem Gerät).</>}</span>
            {!lauf || lauf.fertig
              ? (ohneGesamt > 0 && <button onClick={ermitteln}>Beträge ermitteln</button>)
              : <button className="btn-secondary" onClick={() => { abbruch.current = true }}>Abbrechen</button>}
          </div>
        )}
      </div>

      <div className="module">
        <h2>{jahr ? `Ausgaben je Monat ${jahr}` : 'Ausgaben je Jahr'}</h2>
        {a.verlauf.some((x) => x.v > 0) ? (
          <div className="saeulen">
            {a.verlauf.map((x) => (
              <button key={x.k} className="saeule" title={`${x.titel}: ${fmtBetrag(x.v)}`} onClick={() => x.jahr ? setJahr(x.jahr) : undefined}>
                <b style={{ fontSize: '.68rem' }}>{x.v ? Math.round(x.v).toLocaleString('de-DE') : ''}</b>
                <i style={{ height: `${Math.max(x.v ? 4 : 0, (x.v / maxV) * 120)}px` }} /><small>{x.k}</small>
              </button>
            ))}
          </div>
        ) : <Empty>Keine Beträge in diesem Zeitraum.</Empty>}
      </div>

      <div className="dash-grid">
        <div className="module">
          <h2>Je Rechnungssteller</h2>
          <table className="auswertung-tabelle">
            <thead><tr><th>Rechnungssteller</th><th className="zahl">Anzahl</th><th className="zahl">Summe</th><th className="zahl opt">Ø</th></tr></thead>
            <tbody>
              {a.aussteller.map((x) => (
                <tr key={x.name} className="klickbar" onClick={() => onNavigate('rechnungen', { aussteller: x.name, jahr: jahr || undefined })}>
                  <td>{x.name}<span className="anteil"><i style={{ width: `${(x.summe / maxA) * 100}%` }} /></span></td>
                  <td className="zahl">{x.n}{x.ohne ? <span className="muted small"> ({x.ohne} ohne)</span> : ''}</td>
                  <td className="zahl"><strong>{fmtBetrag(x.summe)}</strong></td>
                  <td className="zahl muted opt">{x.n - x.ohne ? fmtBetrag(x.summe / (x.n - x.ohne)) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="module">
          <h2>Größte Rechnungen</h2>
          <table className="auswertung-tabelle"><tbody>
            {a.groesste.map((r) => (
              <tr key={r.id} className="klickbar" onClick={() => onNavigate('rechnungen', { aussteller: r.aussteller, id: r.id })}>
                <td>{r.aussteller}<div className="small muted">{fmtDatum(r.datum)}</div></td><td className="zahl"><strong>{fmtBetrag(r.betrag)}</strong></td>
              </tr>
            ))}
          </tbody></table>
          {a.tags.length > 0 && (
            <>
              <h2 style={{ marginTop: '1.25rem' }}>Je Tag</h2>
              <table className="auswertung-tabelle"><tbody>
                {a.tags.map((t) => (
                  <tr key={t.name} className="klickbar" onClick={() => onNavigate('rechnungen', { tag: t.name })}>
                    <td>#{t.name}</td><td className="zahl">{t.n}</td><td className="zahl"><strong>{fmtBetrag(t.summe)}</strong></td>
                  </tr>
                ))}
              </tbody></table>
              <p className="small muted">Eine Rechnung mit mehreren Tags zählt bei jedem Tag mit.</p>
            </>
          )}
        </div>
      </div>
    </>
  )
}
