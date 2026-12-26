import { Fragment, useMemo, useRef, useState } from 'react'
import { useData } from '../DataContext'
import { produktSchluessel, positionsPruefung } from '../erkennung'
import { useAktionen } from '../aktionen'
import { Stat, Empty, Field, fmtBetrag, fmtDatum, useTop5, hatTag, TagFilter, TagTabelle } from './ui'
import { alleTags } from './Tags'
import Detail from './Detail'

const merk = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch { return null } }
const stueckpreis = (p) => (p.einzel != null ? p.einzel : p.menge ? p.betrag / p.menge : p.betrag)

function csv(zeilen) {
  const feld = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const zahl = (n) => (n == null ? '' : String(Math.round(n * 1000) / 1000).replace('.', ','))
  const out = [['Datum', 'Geschäft', 'Produkt', 'Menge', 'Einzelpreis', 'Preis (EUR)'].join(';')]
  for (const p of zeilen) out.push([fmtDatum(p.datum), p.aussteller, p.text, zahl(p.menge), zahl(p.einzel), zahl(p.betrag)].map(feld).join(';'))
  const blob = new Blob(['﻿' + out.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = `Einkaeufe-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export default function Einkaeufe({ onNavigate }) {
  const { rechnungen, regeln, tagsVon } = useData()
  const [wahl, setWahl] = useState([])
  const { teilweiseGelesen, vollstaendigLesen } = useAktionen()
  const [lesen, setLesen] = useState(null)
  const abbruch = useRef(false)
  const [abwOffen, setAbwOffen] = useState(false)
  const mitPos = useMemo(() => rechnungen.filter((r) => r.positionen?.length), [rechnungen])
  const flagge = useMemo(() => new Set(regeln.filter((r) => r.positionen).map((r) => r.name.toLowerCase())), [regeln])
  const teilweise = useMemo(() => teilweiseGelesen(rechnungen.filter((r) => r.positionenQuelle === 'Text' || (r.aussteller && flagge.has(r.aussteller.toLowerCase()) && r.positionenQuelle !== 'entfernt' && r.positionenQuelle !== 'manuell'))), [rechnungen, flagge, teilweiseGelesen])
  const abweichend = useMemo(() => mitPos.map((r) => ({ r, p: positionsPruefung(r.positionen, r.betrag) })).filter((x) => x.p.status === 'abweichung')
    .sort((a, b) => (b.r.datum || '').localeCompare(a.r.datum || '')), [mitPos])
  async function vollstaendig() {
    abbruch.current = false; setLesen({ text: 'Starte …' })
    const n = await vollstaendigLesen(teilweise, (t) => setLesen({ text: t }), abbruch)
    setLesen({ fertig: true, text: `Fertig: ${n} ${n === 1 ? 'Rechnung' : 'Rechnungen'} vollständig gelesen.` })
  }
  const [jahr, setJahr] = useState('')
  const [laden, setLaden] = useState('')
  const [gruppe, setGruppe] = useState('')
  const [suche, setSuche] = useState('')
  const [sort, setSort] = useState(() => merk('einkaufSort') || 'summe')
  const [auf, setAuf] = useState(null)
  const [offen, setOffen] = useState(null)

  // alle Positionen als flache Liste
  const alle = useMemo(() => rechnungen
    .filter((r) => r.positionen?.length)
    .flatMap((r) => r.positionen.map((p, i) => ({ ...p, key: produktSchluessel(p.text), datum: r.datum || '', aussteller: r.aussteller || '–', rid: r.id, nr: i, tags: tagsVon(r) }))), [rechnungen, tagsVon])
  const tags = useMemo(() => alleTags(mitPos, tagsVon), [mitPos, tagsVon])
  const jahre = useMemo(() => [...new Set(alle.map((p) => p.datum.slice(0, 4)).filter(Boolean))].sort().reverse(), [alle])
  const gruppen = useMemo(() => [...new Set(alle.map((p) => p.gruppe).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')), [alle])
  const laeden = useMemo(() => [...new Set(alle.map((p) => p.aussteller))].sort((a, b) => a.localeCompare(b, 'de')), [alle])

  const auswahl = useMemo(() => {
    const q = suche.trim().toLowerCase()
    return alle.filter((p) => (!jahr || p.datum.startsWith(jahr)) && (!laden || p.aussteller === laden) && (!gruppe || p.gruppe === gruppe) && hatTag(p.tags, wahl) && (!q || p.text.toLowerCase().includes(q)))
  }, [alle, jahr, laden, gruppe, suche, wahl])

  const produkte = useMemo(() => {
    const m = new Map()
    for (const p of auswahl) {
      const e = m.get(p.key) || { key: p.key, namen: new Map(), kaeufe: [], summe: 0, menge: 0 }
      e.namen.set(p.text, (e.namen.get(p.text) || 0) + 1)
      e.kaeufe.push(p); e.summe += p.betrag; e.menge += p.menge ?? 1
      m.set(p.key, e)
    }
    const liste = [...m.values()].map((e) => {
      const k = e.kaeufe.sort((a, b) => a.datum.localeCompare(b.datum))
      const erster = stueckpreis(k[0]), letzter = stueckpreis(k[k.length - 1])
      return {
        ...e, name: [...e.namen.entries()].sort((a, b) => b[1] - a[1])[0][0],
        schnitt: e.kaeufe.reduce((s, p) => s + stueckpreis(p), 0) / e.kaeufe.length,
        letzter, letztesDatum: k[k.length - 1].datum, aenderung: k.length > 1 && erster ? (letzter - erster) / Math.abs(erster) : null,
        laeden: [...new Set(k.map((p) => p.aussteller))],
      }
    })
    const s = {
      summe: (a, b) => b.summe - a.summe, anzahl: (a, b) => b.kaeufe.length - a.kaeufe.length || b.summe - a.summe,
      name: (a, b) => a.name.localeCompare(b.name, 'de'), preis: (a, b) => (b.aenderung ?? -Infinity) - (a.aenderung ?? -Infinity),
    }[sort]
    return liste.sort(s)
  }, [auswahl, sort])

  const k = useMemo(() => ({
    bons: new Set(auswahl.map((p) => p.rid)).size, positionen: auswahl.length,
    summe: auswahl.reduce((s, p) => s + p.betrag, 0),
    jeLaden: [...auswahl.reduce((m, p) => m.set(p.aussteller, (m.get(p.aussteller) || 0) + p.betrag), new Map()).entries()].sort((a, b) => b[1] - a[1]),
    jeGruppe: [...auswahl.filter((p) => p.gruppe).reduce((m, p) => m.set(p.gruppe, (m.get(p.gruppe) || 0) + p.betrag), new Map()).entries()].sort((a, b) => b[1] - a[1]),
  }), [auswahl])

  const jeTag = useMemo(() => {
    const m = new Map()
    for (const p of auswahl) for (const t of p.tags) {
      const e = m.get(t.toLowerCase()) || { name: t, bons: new Set(), summe: 0 }
      e.bons.add(p.rid); e.summe += p.betrag; m.set(t.toLowerCase(), e)
    }
    return [...m.values()].map((e) => ({ name: e.name, n: e.bons.size, summe: e.summe })).sort((a, b) => b.summe - a.summe)
  }, [auswahl])
  const [topProdukte, mehrP] = useTop5(produkte)
  const [topLaeden, mehrL] = useTop5(k.jeLaden)
  const [topGruppen, mehrGr] = useTop5(k.jeGruppe)
  const [topAbw, mehrAbw] = useTop5(abweichend)

  const hinweise = (
    <>
      {(teilweise.length > 0 || lesen) && (
        <div className="banner banner-info">
          <span>{lesen ? <>{!lesen.fertig && '⏳ '}{lesen.text}</> : <><strong>{teilweise.length}</strong> mehrseitige {teilweise.length === 1 ? 'Rechnung wurde' : 'Rechnungen wurden'} bisher nur teilweise gelesen (frühere Version: nur die ersten Seiten) – Produkte von hinteren Seiten fehlen deshalb.</>}</span>
          {!lesen || lesen.fertig ? (teilweise.length > 0 && <button onClick={vollstaendig}>Vollständig lesen</button>) : <button className="btn-secondary" onClick={() => { abbruch.current = true }}>Abbrechen</button>}
        </div>
      )}
      {abweichend.length > 0 && (
        <div className="banner">
          <span><strong>{abweichend.length}</strong> {abweichend.length === 1 ? 'Rechnung, bei der' : 'Rechnungen, bei denen'} die Positionen nicht zum Gesamtbetrag passen – dort fehlen vermutlich Produkte oder Zeilen wurden falsch gelesen.</span>
          <button className="btn-secondary" onClick={() => setAbwOffen(!abwOffen)}>{abwOffen ? 'Ausblenden' : 'Anzeigen'}</button>
        </div>
      )}
      {abwOffen && abweichend.length > 0 && (
        <div className="module">
          <table className="auswertung-tabelle">
            <thead><tr><th>Rechnung</th><th className="zahl">Positionen</th><th className="zahl">Gesamtbetrag</th><th className="zahl">Differenz</th></tr></thead>
            <tbody>{topAbw.map(({ r, p }) => (
              <tr key={r.id} className="produkt-zeile" onClick={() => setOffen(r.id)}>
                <td>{fmtDatum(r.datum)} · {r.aussteller || r.dateiname}<div className="small muted">{r.positionen.length} Positionen · {r.seiten || '?'} Seite(n)</div></td>
                <td className="zahl">{fmtBetrag(p.summe)}</td><td className="zahl">{fmtBetrag(r.betrag)}</td><td className="zahl"><strong>{fmtBetrag(p.differenz)}</strong></td>
              </tr>))}</tbody>
          </table>
          {mehrAbw}
          <p className="small muted">Antippen öffnet die Rechnung. Unter „Erkannter Text anzeigen“ siehst du, welche Zeilen die App gelesen hat.</p>
        </div>
      )}
    </>
  )

  if (!alle.length) return (
    <>{hinweise}<div className="module">
      <h2>Noch keine Einkäufe</h2>
      <p>Hier sammelt die App die einzelnen Positionen von Kassenbons und Einkaufsrechnungen – Produkt, Menge und Preis je Zeile – und wertet sie aus.</p>
      <ol className="steps">
        <li>Unter <button className="link" onClick={() => onNavigate('regeln')}>Rechnungssteller</button> z. B. deinen Supermarkt öffnen und <strong>„Einzelpositionen erfassen“</strong> einschalten. Vorhandene Rechnungen werden dann gleich gelesen, neue automatisch.</li>
        <li>Oder bei einer einzelnen Rechnung unter <strong>Positionen</strong> auf „Positionen erkennen“ tippen.</li>
      </ol>
      {regeln.some((r) => r.positionen) && <p className="small muted">Eingeschaltet bei: {regeln.filter((r) => r.positionen).map((r) => r.name).join(', ')}</p>}
    </div>{offen && <Detail id={offen} onClose={() => setOffen(null)} />}</>
  )

  return (
    <div className="kompakt">
      {hinweise}
      <div className="module">
        <div className="filterzeile">
          <Field label="Zeitraum"><select value={jahr} onChange={(e) => setJahr(e.target.value)}><option value="">Alle Jahre</option>{jahre.map((j) => <option key={j}>{j}</option>)}</select></Field>
          <Field label="Geschäft"><select value={laden} onChange={(e) => setLaden(e.target.value)}><option value="">Alle</option>{laeden.map((l) => <option key={l}>{l}</option>)}</select></Field>
          {gruppen.length > 0 && <Field label="Warengruppe"><select value={gruppe} onChange={(e) => setGruppe(e.target.value)}><option value="">Alle</option>{gruppen.map((g) => <option key={g}>{g}</option>)}</select></Field>}
          <Field label="Produkt suchen"><input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="z. B. Milch" /></Field>
          <button className="btn-secondary" style={{ marginLeft: 'auto' }} onClick={() => csv([...auswahl].sort((a, b) => a.datum.localeCompare(b.datum)))}>⬇︎ Als CSV</button>
        </div>
        <TagFilter tags={tags} wahl={wahl} onChange={setWahl} />
        <div className="dashboard-grid">
          <Stat label="Summe der Positionen" value={fmtBetrag(k.summe)} />
          <Stat label="Einkäufe" value={k.bons} sub={`${k.positionen} Positionen`} />
          <Stat label="Verschiedene Produkte" value={produkte.length} />
          <Stat label="Ø je Einkauf" value={fmtBetrag(k.bons ? k.summe / k.bons : 0)} />
        </div>
        {k.jeLaden.length > 1 && <p className="small muted">{topLaeden.map(([l, s]) => `${l}: ${fmtBetrag(s)}`).join(' · ')} {mehrL}</p>}
        {k.jeGruppe.length > 0 && !gruppe && (
          <div className="chip-row" style={{ marginTop: '.5rem' }}>
            {topGruppen.map(([g, s]) => <button key={g} className="filter-chip" onClick={() => setGruppe(g)}>{g} <b>{fmtBetrag(s)}</b></button>)}
            {mehrGr}
          </div>
        )}
      </div>

      <div className="module">
        <div className="module-head">
          <h2>Produkte</h2>
          <div className="seg-mini">
            {[['summe', 'Summe'], ['anzahl', 'Häufigkeit'], ['preis', 'Preisänderung'], ['name', 'A–Z']].map(([s, l]) => (
              <button key={s} className={sort === s ? 'an' : ''} onClick={() => { setSort(s); merk('einkaufSort', s) }}>{l}</button>
            ))}
          </div>
        </div>
        {produkte.length ? (
          <table className="auswertung-tabelle">
            <thead><tr><th>Produkt</th><th className="zahl">Käufe</th><th className="zahl">Summe</th><th className="zahl opt">Ø Preis</th><th className="zahl">Zuletzt</th></tr></thead>
            <tbody>
              {topProdukte.map((p) => (
                <Fragment key={p.key}>
                  <tr className="produkt-zeile" onClick={() => setAuf(auf === p.key ? null : p.key)}>
                    <td><span className={`pfeil${auf === p.key ? ' auf' : ''}`}>▶</span> {p.name}<div className="small muted">{p.laeden.join(', ')}{p.kaeufe[0].gruppe ? ` · ${p.kaeufe[0].gruppe}` : ''}</div></td>
                    <td className="zahl">{p.kaeufe.length}{p.menge !== p.kaeufe.length ? <div className="small muted">{String(Math.round(p.menge * 1000) / 1000).replace('.', ',')} Einh.</div> : null}</td>
                    <td className="zahl"><strong>{fmtBetrag(p.summe)}</strong></td>
                    <td className="zahl opt">{fmtBetrag(p.schnitt)}</td>
                    <td className="zahl">{fmtBetrag(p.letzter)}
                      {p.aenderung != null && Math.abs(p.aenderung) >= 0.005 && <div className={`small ${p.aenderung > 0 ? 'trend-hoch' : 'trend-runter'}`}>{p.aenderung > 0 ? '▲' : '▼'} {Math.abs(Math.round(p.aenderung * 100))} %</div>}
                    </td>
                  </tr>
                  {auf === p.key && [...p.kaeufe].reverse().map((x) => (
                    <tr key={`${x.rid}-${x.nr}`} className="verlauf produkt-zeile" onClick={() => setOffen(x.rid)}>
                      <td>{fmtDatum(x.datum)} · {x.aussteller}<div className="small muted">{x.text}</div></td>
                      <td className="zahl">{x.menge != null ? String(x.menge).replace('.', ',') : '1'}</td>
                      <td className="zahl">{fmtBetrag(x.betrag)}</td>
                      <td className="zahl opt">{x.einzel != null ? `${fmtBetrag(x.einzel)}/Einh.` : ''}{x.regulaer ? <div className="small aktion">Aktion statt {fmtBetrag(x.regulaer)}</div> : null}</td>
                      <td className="zahl"><button className="link small">Bon öffnen</button></td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        ) : <Empty>Keine Positionen für diese Auswahl.</Empty>}
        {mehrP}
        <p className="small muted" style={{ marginTop: '.6rem' }}>Preisänderung: Stückpreis beim letzten gegenüber dem ersten Kauf im gewählten Zeitraum. Gleich geschriebene Produkte werden zusammengefasst (Groß-/Kleinschreibung und Satzzeichen egal).</p>
      </div>
      {jeTag.length > 0 && (
        <div className="module">
          <h2>Je Hashtag</h2>
          <TagTabelle zeilen={jeTag} onWahl={(t) => setWahl([t])} />
        </div>
      )}
      {offen && <Detail id={offen} onClose={() => setOffen(null)} />}
    </div>
  )
}
