import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useData } from '../DataContext'
import { useAktionen } from '../aktionen'
import { alleTags } from './Tags'
import { Stat, Empty, RecCard, Field, fmtBetrag, fmtDatum, MONATE, useTop5, hatTag, TagFilter, TagTabelle, summenJeTag, Ava, ZeitraumWahl, imZeitraum, zeitraumMonate, zeitraumName, seitenText, parseBetrag } from './ui'
import Detail from './Detail'
import ProdukteVerlauf from './ProdukteVerlauf'

const MON_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

const OHNE = '—' // Filter „ohne Steuerkategorie“
const LEER = { kategorie: '', upload: '', von: '', bis: '', suche: '' }

function csvHerunterladen(liste, tagsVon, kategorieVon, kommentarVon) {
  const feld = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const zeilen = [['Rechnungsdatum', 'Rechnungssteller', 'Betrag (EUR)', 'Tags', 'Status', 'Datei', 'Steuerkategorie', 'Kommentar'].join(';')]
  for (const r of liste) {
    zeilen.push([fmtDatum(r.datum === null ? null : r.datum), r.aussteller || '', r.betrag == null ? '' : r.betrag.toFixed(2).replace('.', ','),
      tagsVon(r).join(', '), r.status === 'sortiert' ? 'abgelegt' : 'zu prüfen', r.dateiname, kategorieVon(r), kommentarVon(r)].map(feld).join(';'))
  }
  const blob = new Blob(['﻿' + zeilen.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = `Rechnungen-Auswertung-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export default function Auswertung({ onNavigate }) {
  const { rechnungen, texte, tagsVon, regeln, seitenVon, kategorieVon, kommentarVon } = useData()
  const [mehr, setMehr] = useState(LEER) // weitere Filter
  const setze = (k) => (e) => setMehr((alt) => ({ ...alt, [k]: e.target.value }))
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
  const [jahr, setJahr] = useState(() => jahre[0] || '') // Jahr, '12m', '24m' oder '' (alle)
  const [steller, setSteller] = useState('')
  const [detail, setDetail] = useState(null)
  const [balken, setBalken] = useState(null) // angetippter Balken im Zeitverlauf
  const zurListe = useCallback((el) => el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), [])
  // lange Verläufe zeigen zuerst die neuesten Monate
  const zumEnde = useCallback((el) => { if (el) el.scrollLeft = el.scrollWidth }, [])
  const einJahr = /^\d{4}$/.test(jahr) ? jahr : undefined
  const stellerListe = useMemo(() => [...new Set(rechnungen.filter((r) => r.status === 'sortiert').map((r) => r.aussteller))].sort((a, b) => a.localeCompare(b, 'de')), [rechnungen])
  const [wahl, setWahl] = useState([])
  const tag = wahl.length === 1 ? wahl[0] : undefined
  const tags = useMemo(() => alleTags(rechnungen, tagsVon, regeln).filter((t) => t.n > 0), [rechnungen, tagsVon, regeln])

  // Ältere Rechnungen ohne ermittelten Betrag einmalig aus dem gespeicherten Text nachtragen
  const offen = rechnungen.filter((r) => r.betrag === undefined && texte.has(r.id)).length
  useEffect(() => { if (offen > 0) betraegeNachtragen() }, [offen, betraegeNachtragen])

  const kategorien = useMemo(() => [...new Set(rechnungen.map(kategorieVon).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'de')), [rechnungen, kategorieVon])
  const auswahl = useMemo(() => {
    // unvollständige Eingaben gelten noch nicht als Filter
    const zahl = (s) => (Number.isFinite(parseBetrag(s)) ? parseBetrag(s) : null)
    const min = zahl(mehr.von), max = zahl(mehr.bis), q = mehr.suche.trim().toLowerCase()
    return rechnungen.filter((r) => r.status === 'sortiert'
      && imZeitraum(r.datum, jahr)
      && (!steller || r.aussteller === steller)
      && hatTag(tagsVon(r), wahl)
      && (!mehr.kategorie || (mehr.kategorie === OHNE ? !kategorieVon(r) : kategorieVon(r) === mehr.kategorie))
      && (!mehr.upload || !!r.stbDatum === (mehr.upload === 'hoch'))
      && (min == null || (r.betrag != null && r.betrag >= min))
      && (max == null || (r.betrag != null && r.betrag <= max))
      && (!q || `${r.aussteller} ${r.dateiname} ${kommentarVon(r)}`.toLowerCase().includes(q)))
  }, [rechnungen, jahr, steller, wahl, tagsVon, mehr, kategorieVon, kommentarVon])
  const gefiltert = Object.values(mehr).some(Boolean)
  const jeKategorie = useMemo(() => {
    const m = new Map()
    for (const r of auswahl) {
      const k = kategorieVon(r)
      const e = m.get(k) || { name: k, n: 0, summe: 0 }
      e.n++; e.summe += r.betrag || 0
      m.set(k, e)
    }
    return [...m.values()].sort((x, y) => (!x.name) - (!y.name) || y.summe - x.summe)
  }, [auswahl, kategorieVon])
  const [kategorieZeilen, mehrK] = useTop5(jeKategorie)

  const a = useMemo(() => {
    const mit = auswahl.filter((r) => r.betrag != null)
    const summe = mit.reduce((s, r) => s + r.betrag, 0)
    // Verlauf: bis zu zwei Jahre je Monat, längere Zeiträume und „Alle Jahre“ je Jahr
    const monatsKeys = zeitraumMonate(jahr)
    const jeMonat = monatsKeys.length > 0 && monatsKeys.length <= 24
    const summeVon = (k) => mit.filter((r) => r.datum.startsWith(k)).reduce((s, r) => s + r.betrag, 0)
    const jahresKeys = jahr ? [...new Set(monatsKeys.map((k) => k.slice(0, 4)))] : [...new Set(auswahl.map((r) => r.datum.slice(0, 4)))].sort()
    const verlauf = jeMonat
      ? monatsKeys.map((k) => { const i = +k.slice(5) - 1; return { id: k, k: einJahr ? MON_KURZ[i] : `${MON_KURZ[i]} ${k.slice(2, 4)}`, titel: `${MONATE[i]} ${k.slice(0, 4)}`, v: summeVon(k) } })
      : jahresKeys.map((j) => ({ id: j, k: j, titel: j, v: summeVon(j), jahr: j }))
    const jeA = new Map()
    for (const r of auswahl) {
      const e = jeA.get(r.aussteller) || { name: r.aussteller, n: 0, summe: 0, ohne: 0 }
      e.n++; if (r.betrag != null) e.summe += r.betrag; else e.ohne++
      jeA.set(r.aussteller, e)
    }
    const monate = jahr ? new Set(mit.map((r) => r.datum.slice(0, 7))).size : 0
    return {
      summe, anzahl: auswahl.length, mitBetrag: mit.length, ohne: auswahl.length - mit.length,
      schnitt: mit.length ? summe / mit.length : 0, proMonat: monate ? summe / monate : 0,
      jeMonat, verlauf, aussteller: [...jeA.values()].sort((x, y) => y.summe - x.summe || x.name.localeCompare(y.name, 'de')),
      tags: summenJeTag(auswahl, tagsVon),
      groesste: [...mit].sort((x, y) => y.betrag - x.betrag),
    }
  }, [auswahl, jahr, einJahr, tagsVon])
  const maxV = Math.max(1, ...a.verlauf.map((x) => x.v))
  const maxA = Math.max(1, ...a.aussteller.map((x) => x.summe))

  const [aussteller, mehrA] = useTop5(a.aussteller)
  const [groesste, mehrG] = useTop5(a.groesste)
  const liste = useMemo(() => [...auswahl].sort((x, y) => y.datum.localeCompare(x.datum)), [auswahl])
  const [sichtbar, mehrR] = useTop5(liste)
  const gewaehlt = a.verlauf.find((x) => x.id === balken)
  const imBalken = gewaehlt ? liste.filter((r) => r.datum.startsWith(gewaehlt.id)) : []
  const mitProdukten = auswahl.filter((r) => r.positionen?.length).length

  if (!rechnungen.length) return <div className="module"><Empty>Noch keine Rechnungen – über „Hinzufügen“ geht es los.</Empty></div>

  return (
    <div className="kompakt">
      <div className="module">
        <div className="filterzeile">
          <Field label="Rechnungssteller">
            <select value={steller} onChange={(e) => setSteller(e.target.value)}>
              <option value="">Alle</option>{stellerListe.map((n) => <option key={n}>{n}</option>)}
            </select>
          </Field>
          <Field label="Zeitraum"><ZeitraumWahl wert={jahr} jahre={jahre} onChange={setJahr} /></Field>
          <button className="btn-secondary" style={{ marginLeft: 'auto' }} onClick={() => csvHerunterladen([...auswahl].sort((x, y) => x.datum.localeCompare(y.datum)), tagsVon, kategorieVon, kommentarVon)}>⬇︎ Als CSV (Excel/Numbers)</button>
        </div>
        <div className="filterzeile">
          <Field label="Steuerkategorie">
            <select value={mehr.kategorie} onChange={setze('kategorie')}>
              <option value="">Alle</option><option value={OHNE}>ohne</option>{kategorien.map((k) => <option key={k}>{k}</option>)}
            </select>
          </Field>
          <Field label="Hochgeladen">
            <select value={mehr.upload} onChange={setze('upload')}>
              <option value="">Alle</option><option value="offen">Noch nicht</option><option value="hoch">Bereits</option>
            </select>
          </Field>
          <Field label="Betrag von"><input className="betrag-filter" inputMode="decimal" value={mehr.von} onChange={setze('von')} placeholder="€" /></Field>
          <Field label="bis"><input className="betrag-filter" inputMode="decimal" value={mehr.bis} onChange={setze('bis')} placeholder="€" /></Field>
          <Field label="Suchen"><input type="search" value={mehr.suche} onChange={setze('suche')} placeholder="Name, Datei, Kommentar" /></Field>
          {gefiltert && <button className="btn-secondary" onClick={() => setMehr(LEER)}>Filter zurücksetzen</button>}
        </div>
        <TagFilter tags={tags} wahl={wahl} onChange={setWahl} />
        <div className="dashboard-grid">
          <Stat label={`Summe ${steller ? `${steller} · ` : ''}${zeitraumName(jahr)}${wahl.map((w) => ` · #${w}`).join('')}`} value={fmtBetrag(a.summe)} sub={`${a.mitBetrag} Rechnungen mit Betrag`} />
          <Stat label="Durchschnitt je Rechnung" value={fmtBetrag(a.schnitt)} />
          {jahr ? <Stat label="Durchschnitt je Monat" value={fmtBetrag(a.proMonat)} sub="über Monate mit Rechnungen" /> : <Stat label="Rechnungssteller" value={a.aussteller.length} />}
          <Stat label="Ohne Betrag" value={a.ohne} accent={a.ohne ? '#b45309' : undefined}
            sub={a.ohne ? 'antippen zum Nachtragen' : 'alle erfasst'} onClick={a.ohne ? () => onNavigate('rechnungen', { ohneBetrag: true, jahr: einJahr, aussteller: steller || undefined, tag }) : undefined} />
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
        <h2>{a.jeMonat ? 'Betrag je Monat' : 'Betrag je Jahr'}{jahr ? `, ${zeitraumName(jahr)}` : ''}</h2>
        {a.verlauf.some((x) => x.v > 0) ? (
          <div className={`saeulen${a.verlauf.length > 12 ? ' lang' : ''}`} ref={zumEnde} key={`${jahr}-${steller}`}>
            {a.verlauf.map((x) => (
              <button key={x.id} className={`saeule${x.id === balken ? ' an' : ''}`} aria-pressed={x.id === balken} title={`${x.titel}: ${fmtBetrag(x.v)}`} onClick={() => setBalken(x.id === balken ? null : x.id)}>
                <b style={{ fontSize: '.68rem' }}>{x.v ? Math.round(x.v).toLocaleString('de-DE') : ''}</b>
                <i style={{ height: `${Math.max(x.v ? 4 : 0, (x.v / maxV) * 60)}px` }} /><small>{x.k}</small>
              </button>
            ))}
          </div>
        ) : <Empty>Keine Beträge in diesem Zeitraum.</Empty>}
        {!gewaehlt && a.verlauf.some((x) => x.v > 0) && <p className="small muted">Balken antippen, um die Rechnungen zu sehen.</p>}
      </div>

      {gewaehlt && (
        <div className="module" ref={zurListe} key={gewaehlt.id}>
          <div className="module-head">
            <h2>Rechnungen {gewaehlt.titel} ({imBalken.length})</h2>
            {gewaehlt.jahr && <button className="btn-secondary" onClick={() => { setJahr(gewaehlt.jahr); setBalken(null) }}>Monate anzeigen</button>}
            <button className="btn-secondary" onClick={() => setBalken(null)}>Schließen</button>
          </div>
          {imBalken.length ? (
            <div className="zeilen">
              {imBalken.map((r) => (
                <button key={r.id} className="zeile" onClick={() => setDetail(r.id)}>
                  <Ava name={r.aussteller} />
                  <span className="zeile-text"><strong className="ellipsis">{r.aussteller}</strong><span className="small muted ellipsis">{[fmtDatum(r.datum), seitenText(seitenVon(r))].filter(Boolean).join(' · ')}</span></span>
                  <span className="zeile-betrag">{fmtBetrag(r.betrag)}</span>
                </button>
              ))}
            </div>
          ) : <Empty>Keine Rechnungen.</Empty>}
        </div>
      )}

      {steller && (
        <div className="module">
          <h2>Rechnungen von {steller}</h2>
          {sichtbar.length ? (
            <div className="zeilen">
              {sichtbar.map((r) => (
                <button key={r.id} className="zeile" onClick={() => setDetail(r.id)}>
                  <Ava name={r.aussteller} />
                  <span className="zeile-text"><strong className="ellipsis">{fmtDatum(r.datum)}</strong><span className="small muted ellipsis">{[seitenText(seitenVon(r)), r.dateiname].filter(Boolean).join(' · ')}</span></span>
                  <span className="zeile-betrag">{fmtBetrag(r.betrag)}</span>
                </button>
              ))}
            </div>
          ) : <Empty>Keine Rechnungen in diesem Zeitraum.</Empty>}
          {mehrR}
          {mitProdukten > 0
            ? <p><button onClick={() => onNavigate('einkaeufe', { laden: steller, zeitraum: jahr })}>🛒 Produkte von {steller} auswerten</button></p>
            : <p className="small muted">Keine Produkte erfasst. Dafür unter <button className="link" onClick={() => onNavigate('regeln')}>Rechnungssteller</button> bei {steller} „Einzelpositionen erfassen“ einschalten.</p>}
        </div>
      )}

      <div className="dash-grid">
        <div className="module">
          <h2>Je Rechnungssteller</h2>
          <table className="auswertung-tabelle">
            <thead><tr><th>Rechnungssteller</th><th className="zahl">Anzahl</th><th className="zahl">Summe</th><th className="zahl opt">Ø</th></tr></thead>
            <tbody>
              {aussteller.map((x) => (
                <tr key={x.name} className="klickbar" onClick={() => setSteller(x.name)}>
                  <td>{x.name}<span className="anteil"><i style={{ width: `${(x.summe / maxA) * 100}%` }} /></span></td>
                  <td className="zahl">{x.n}{x.ohne ? <span className="muted small"> ({x.ohne} ohne)</span> : ''}</td>
                  <td className="zahl"><strong>{fmtBetrag(x.summe)}</strong></td>
                  <td className="zahl muted opt">{x.n - x.ohne ? fmtBetrag(x.summe / (x.n - x.ohne)) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {mehrA}
        </div>
        <div className="module">
          <h2>Größte Rechnungen</h2>
          <table className="auswertung-tabelle"><tbody>
            {groesste.map((r) => (
              <tr key={r.id} className="klickbar" onClick={() => onNavigate('rechnungen', { aussteller: r.aussteller, id: r.id })}>
                <td>{r.aussteller}<div className="small muted">{fmtDatum(r.datum)}</div></td><td className="zahl"><strong>{fmtBetrag(r.betrag)}</strong></td>
              </tr>
            ))}
          </tbody></table>
          {mehrG}
        </div>
      </div>
      {kategorien.length > 0 && (
        <div className="module">
          <h2>Je Steuerkategorie</h2>
          <table className="auswertung-tabelle">
            <thead><tr><th>Steuerkategorie</th><th className="zahl">Anzahl</th><th className="zahl">Summe</th></tr></thead>
            <tbody>{kategorieZeilen.map((x) => (
              <tr key={x.name || OHNE} className="klickbar" onClick={() => setMehr((alt) => ({ ...alt, kategorie: x.name || OHNE }))}>
                <td>{x.name || <span className="muted">ohne Kategorie</span>}</td><td className="zahl">{x.n}</td><td className="zahl"><strong>{fmtBetrag(x.summe)}</strong></td>
              </tr>
            ))}</tbody>
          </table>
          {mehrK}
        </div>
      )}
      {a.tags.length > 0 && (
        <div className="module">
          <h2>Je Hashtag</h2>
          <TagTabelle zeilen={a.tags} onWahl={(t) => onNavigate('rechnungen', { tag: t, jahr: einJahr, aussteller: steller || undefined })} />
        </div>
      )}
      <ProdukteVerlauf rechnungen={auswahl} perioden={a.verlauf} onBeleg={setDetail} />
      {detail && <Detail id={detail} onClose={() => setDetail(null)} />}
    </div>
  )
}
