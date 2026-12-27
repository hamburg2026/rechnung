import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { zipSync } from 'fflate'
import { pdfLaden } from '../db'
import { inventarDocx, belegName } from '../inventar'
import { groesse } from '../daten'
import { useData } from '../DataContext'
import { alleTags } from './Tags'
import { ablageName } from '../erkennung'
import { steuerAufstellung, referenz } from '../steuer'
import { fmtBetrag, fmtDatum, TagFilter } from './ui'
import Detail from './Detail'

function csvHerunterladen(belege, jahr) {
  const feld = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const zeilen = [['Referenz', 'Rechnungsdatum', 'Rechnungssteller', 'Betrag (EUR)', 'Hashtags', 'Datei'].join(';')]
  for (const r of belege) {
    zeilen.push([referenz(r), fmtDatum(r.datum), r.aussteller, r.betrag == null ? '' : r.betrag.toFixed(2).replace('.', ','), r.hashtags.join(', '), ablageName(r)].map(feld).join(';'))
  }
  const url = URL.createObjectURL(new Blob(['\uFEFF' + zeilen.join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = `Steuerbelege-${jahr || 'alle-Jahre'}.csv`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

async function paketHerunterladen(belege, jahr, hashtags, melde) {
  const dateien = {}, fehlend = new Set()
  let i = 0
  for (const r of belege) {
    melde(`Packe Beleg ${++i} von ${belege.length} …`)
    const pdf = await pdfLaden(r.id)
    if (pdf) dateien[`Belege/${belegName(r)}`] = [new Uint8Array(pdf), { level: 0 }]
    else fehlend.add(r.id)
  }
  melde('Erzeuge Inventarliste und ZIP …')
  const name = `Steuerbelege-${jahr || 'alle-Jahre'}`
  dateien[`Inventarliste-${jahr || 'alle-Jahre'}.docx`] = [inventarDocx(belege, { jahr, hashtags, fehlend }), { level: 0 }]
  const blob = new Blob([zipSync(dateien)], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = `${name}.zip`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return `${name}.zip (${groesse(blob.size)}) mit ${belege.length - fehlend.size} PDFs und Inventarliste heruntergeladen.${fehlend.size ? ` ${fehlend.size} PDF(s) fehlen auf diesem Gerät.` : ''}`
}

function Blatt({ a, jahr, onBeleg }) {
  return (
    <div className="steuer-blatt">
      <header>
        <h2>Aufstellung steuerrelevanter Belege</h2>
        <p>{jahr ? `Veranlagungsjahr ${jahr} (nach Rechnungsdatum)` : 'Alle Jahre'} · Stand {fmtDatum(new Date().toLocaleDateString('sv-SE'))}</p>
      </header>

      <h3>Zusammenstellung</h3>
      <table>
        <thead><tr><th>Hashtag</th><th className="zahl">Belege</th><th className="zahl">Summe</th></tr></thead>
        <tbody>{a.abschnitte.map((s) => <tr key={s.name}><td>#{s.name}</td><td className="zahl">{s.zeilen.length}</td><td className="zahl">{fmtBetrag(s.summe)}</td></tr>)}</tbody>
        <tfoot><tr><td>Gesamt</td><td className="zahl">{a.belege.length}</td><td className="zahl">{fmtBetrag(a.summe)}</td></tr></tfoot>
      </table>
      {a.mehrfach > 0 && <p className="fussnote">{a.mehrfach === 1 ? 'Ein Beleg trägt' : `${a.mehrfach} Belege tragen`} mehrere der gewählten Hashtags und steht in jedem Abschnitt, zählt in „Gesamt“ aber nur einmal.</p>}

      {a.abschnitte.map((s) => (
        <section key={s.name}>
          <h3>#{s.name}</h3>
          {s.zeilen.length === 0 ? <p className="fussnote">Keine Belege in diesem Zeitraum.</p> : (
            <table className="belege">
              <thead><tr><th>Referenz</th><th>Datum</th><th>Rechnungssteller</th><th className="opt">Datei</th><th className="zahl">Betrag</th></tr></thead>
              <tbody>{s.zeilen.map((r) => (
                <tr key={r.id} className={onBeleg ? 'klickbar' : ''} onClick={onBeleg && (() => onBeleg(r.id))}>
                  <td style={{ whiteSpace: 'nowrap' }}>{referenz(r)}</td><td>{fmtDatum(r.datum)}</td><td>{r.aussteller}</td><td className="opt">{ablageName(r)}</td>
                  <td className="zahl">{r.betrag == null ? 'fehlt' : fmtBetrag(r.betrag)}</td>
                </tr>
              ))}</tbody>
              <tfoot><tr><td colSpan="3">Summe #{s.name}</td><td className="opt" /><td className="zahl">{fmtBetrag(s.summe)}</td></tr></tfoot>
            </table>
          )}
        </section>
      ))}
    </div>
  )
}

export default function Steuer() {
  const { rechnungen, tagsVon, settings, setSettings } = useData()
  const tags = useMemo(() => alleTags(rechnungen, tagsVon).map((t) => t.name), [rechnungen, tagsVon])
  const jahre = useMemo(() => [...new Set(rechnungen.filter((r) => r.datum).map((r) => r.datum.slice(0, 4)))].sort().reverse(), [rechnungen])
  const [jahr, setJahr] = useState(() => jahre[0] || '')
  const [detail, setDetail] = useState(null)
  const [busy, setBusy] = useState(null)
  const [meldung, setMeldung] = useState(null)

  // Ohne eigene Auswahl gelten alle Hashtags, die „Steuer“ im Namen haben
  const gespeichert = settings.steuerTags
  const wahl = tags.filter((t) => (gespeichert ? gespeichert.some((g) => g.toLowerCase() === t.toLowerCase()) : /steuer/i.test(t)))
  const waehlen = (neu) => setSettings({ ...settings, steuerTags: neu })
  const a = steuerAufstellung(rechnungen, tagsVon, wahl, jahr)

  async function paket() {
    setMeldung(null); setBusy('Bereite vor …')
    try { setMeldung(await paketHerunterladen(a.belege, jahr, wahl, setBusy)) }
    catch (e) { setMeldung(`Fehler: ${e.message}`) }
    finally { setBusy(null) }
  }

  return (
    <div className="steuer">
      <div className="steuer-leiste">
        <label>Jahr
          <select value={jahr} onChange={(e) => setJahr(e.target.value)}>
            <option value="">Alle Jahre</option>{jahre.map((j) => <option key={j}>{j}</option>)}
          </select>
        </label>
        <div className="steuer-knoepfe">
          <button onClick={paket} disabled={!!busy || !a.belege.length}>Belege + Inventarliste (ZIP)</button>
          <button onClick={() => window.print()} disabled={!a.belege.length}>Drucken / als PDF sichern</button>
          <button onClick={() => csvHerunterladen(a.belege, jahr)} disabled={!a.belege.length}>CSV für Excel/Numbers</button>
        </div>
        <TagFilter tags={tags} wahl={wahl} onChange={waehlen} leer="Noch keine gewählt" />
        {!tags.length && <span>Noch keine Hashtags vergeben. Du kannst sie in einer Rechnung oder beim Rechnungssteller eintragen.</span>}
      </div>

      {(busy || meldung) && <p className="steuer-meldung" role="status">{busy || meldung}</p>}

      {(a.ohneBetrag > 0 || a.zuPruefen > 0) && (
        <p className="steuer-hinweis">
          {a.ohneBetrag > 0 && <>Bei {a.ohneBetrag} Beleg(en) fehlt der Betrag, die Summen sind entsprechend unvollständig. </>}
          {a.zuPruefen > 0 && <>{a.zuPruefen} Rechnung(en) mit diesen Hashtags stehen noch unter „Zu prüfen“ und sind nicht enthalten.</>}
        </p>
      )}

      {wahl.length ? (
        <>
          <Blatt a={a} jahr={jahr} onBeleg={setDetail} />
          {createPortal(<div className="print-view"><Blatt a={a} jahr={jahr} /></div>, document.body)}
        </>
      ) : tags.length > 0 && <p className="steuer-hinweis">Wähle oben mindestens einen Hashtag.</p>}
      {detail && <Detail id={detail} onClose={() => setDetail(null)} />}
    </div>
  )
}
