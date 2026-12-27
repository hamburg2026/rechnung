import { Fragment, useMemo, useState } from 'react'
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
  const zeilen = [['Referenz', 'Steuerkategorie', 'Rechnungsdatum', 'Rechnungssteller', 'Betrag (EUR)', 'Hashtags', 'Datei', 'Kommentar'].join(';')]
  for (const r of belege) {
    zeilen.push([referenz(r), r.kategorie, fmtDatum(r.datum), r.aussteller, r.betrag == null ? '' : r.betrag.toFixed(2).replace('.', ','), r.hashtags.join(', '), ablageName(r), r.kommentar].map(feld).join(';'))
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
        <thead><tr><th>Steuerkategorie</th><th className="zahl">Belege</th><th className="zahl">Summe</th></tr></thead>
        <tbody>{a.abschnitte.map((s) => <tr key={s.name}><td>{s.name}</td><td className="zahl">{s.zeilen.length}</td><td className="zahl">{fmtBetrag(s.summe)}</td></tr>)}</tbody>
        <tfoot><tr><td>Gesamt</td><td className="zahl">{a.belege.length}</td><td className="zahl">{fmtBetrag(a.summe)}</td></tr></tfoot>
      </table>

      <h3>Belege</h3>
      {a.belege.length === 0 ? <p className="fussnote">Keine Belege in diesem Zeitraum.</p> : (
        <table className="belege">
          <thead><tr><th>Referenz</th><th>Datum</th><th>Rechnungssteller</th><th className="opt">Hashtags</th><th className="opt datei">Datei</th><th className="zahl">Betrag</th></tr></thead>
          {a.abschnitte.map((s) => (
            <tbody key={s.name}>
              <tr className="kat-kopf"><th colSpan="3">{s.name}</th><th className="opt" /><th className="opt datei" /><th /></tr>
              {s.zeilen.map((r) => (
                <Fragment key={r.id}>
                  <tr className={`${onBeleg ? 'klickbar' : ''}${r.kommentar ? ' mit-detail' : ''}`} onClick={onBeleg && (() => onBeleg(r.id))}>
                    <td style={{ whiteSpace: 'nowrap' }}>{referenz(r)}</td><td>{fmtDatum(r.datum)}</td><td>{r.aussteller}</td>
                    <td className="opt">{r.hashtags.map((t) => `#${t}`).join(' ')}</td><td className="opt datei">{ablageName(r)}</td>
                    <td className="zahl">{r.betrag == null ? 'fehlt' : fmtBetrag(r.betrag)}</td>
                  </tr>
                  {r.kommentar && <tr className="detailzeile"><td /><td colSpan="2">{r.kommentar}</td><td className="opt" /><td className="opt datei" /><td /></tr>}
                </Fragment>
              ))}
              <tr className="zwischensumme"><td colSpan="3">Summe {s.name}</td><td className="opt" /><td className="opt datei" /><td className="zahl">{fmtBetrag(s.summe)}</td></tr>
            </tbody>
          ))}
          <tfoot><tr><td colSpan="3">Gesamt</td><td className="opt" /><td className="opt datei" /><td className="zahl">{fmtBetrag(a.summe)}</td></tr></tfoot>
        </table>
      )}
    </div>
  )
}

export default function Steuer() {
  const { rechnungen, tagsVon, settings, setSettings, kategorieVon, kommentarVon } = useData()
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
  const a = steuerAufstellung(rechnungen, tagsVon, wahl, jahr, kategorieVon, kommentarVon)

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
          {a.zuPruefen > 0 && <>{a.zuPruefen} steuerrelevante Rechnung(en) stehen noch unter „Zu prüfen“ und sind nicht enthalten.</>}
        </p>
      )}

      {wahl.length || a.belege.length ? (
        <>
          <Blatt a={a} jahr={jahr} onBeleg={setDetail} />
          {createPortal(<div className="print-view"><Blatt a={a} jahr={jahr} /></div>, document.body)}
        </>
      ) : <p className="steuer-hinweis">Wähle oben einen Hashtag oder trage bei Rechnungen eine Steuerkategorie ein.</p>}
      {detail && <Detail id={detail} onClose={() => setDetail(null)} />}
    </div>
  )
}
