import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { zipSync } from 'fflate'
import { pdfLaden } from '../db'
import { inventarDocx, belegName } from '../inventar'
import { groesse } from '../daten'
import { useData } from '../DataContext'
import { alleTags } from './Tags'
import { ablageName } from '../erkennung'
import { steuerAufstellung, referenz, zusammenfassen, imBereich } from '../steuer'
import { fmtBetrag, fmtDatum, TagFilter } from './ui'
import Detail from './Detail'
import DatumFeld from './DatumFeld'
import SortKopf from './SortKopf'
import { sortiere } from '../sortieren'

function csvHerunterladen(belege, jahr) {
  const feld = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const zeilen = [['Referenz', 'Steuerkategorie', 'Rechnungsdatum', 'Rechnungssteller', 'Betrag (EUR)', 'Hashtags', 'Datei', 'Kommentar', 'Hochgeladen am', 'Seiten'].join(';')]
  for (const r of belege) {
    zeilen.push([referenz(r), r.kategorie, fmtDatum(r.datum), r.aussteller, r.betrag == null ? '' : r.betrag.toFixed(2).replace('.', ','), r.hashtags.join(', '), ablageName(r), r.kommentar, r.stbDatum ? fmtDatum(r.stbDatum) : '', r.seiten || ''].map(feld).join(';'))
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

// kurzes Datum, damit die Belegzeile schmal bleibt
const kurz = (d) => fmtDatum(d).replace(/\.\d\d(?=\d\d$)/, '.')

// Werte je Spalte zum Sortieren (innerhalb der Steuerkategorie)
const SPALTEN = {
  referenz: (r) => referenz(r), datum: (r) => r.datum, seiten: (r) => r.seiten, aussteller: (r) => r.aussteller, hashtags: (r) => r.hashtags.join(' '),
  kommentar: (r) => r.kommentar, upload: (r) => r.stbDatum, betrag: (r) => r.betrag,
}

function Blatt({ a, jahr, upload, nur, onBeleg, gewaehlt, onWaehlen, sort, onSort }) {
  const kopf = { sort, onSort }
  // Spalten vor dem Betrag (Ankreuzfeld nur am Bildschirm)
  const breit = 8 + (onWaehlen ? 1 : 0)
  return (
    <div className="steuer-blatt">
      <header>
        <h2>Aufstellung steuerrelevanter Belege</h2>
        <p>{jahr ? `Veranlagungsjahr ${jahr} (nach Rechnungsdatum)` : 'Alle Jahre'}{upload === 'offen' ? ' · noch nicht hochgeladen' : upload === 'hoch' ? ' · bereits hochgeladen' : ''}{nur ? ` · nur ${nur}` : ''} · Stand {fmtDatum(new Date().toLocaleDateString('sv-SE'))}</p>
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
          <colgroup>{onWaehlen && <col className="c-wahl" />}<col className="c-ref" /><col className="c-datum" /><col className="c-seiten" /><col /><col /><col /><col /><col className="c-stb" /><col className="c-betrag" /></colgroup>
          <thead><tr>{onWaehlen && <th />}
            <SortKopf spalte="referenz" {...kopf}>Referenz</SortKopf><SortKopf spalte="datum" {...kopf}>Datum</SortKopf><SortKopf spalte="seiten" className="zahl" title="Seiten" {...kopf}>S.</SortKopf>
            <SortKopf spalte="aussteller" {...kopf}>Aus­steller</SortKopf><SortKopf spalte="hashtags" {...kopf}>Hash­tags</SortKopf>
            <SortKopf spalte="kommentar" colSpan="2" {...kopf}>Kommentar</SortKopf><SortKopf spalte="upload" {...kopf}>Upload</SortKopf>
            <SortKopf spalte="betrag" className="zahl" {...kopf}>Betrag</SortKopf></tr></thead>
          {a.abschnitte.map((s) => (
            <tbody key={s.name}>
              <tr className="kat-kopf"><th colSpan={breit}>{s.name}</th><th /></tr>
              {s.zeilen.map((r) => (
                <tr key={r.id} className={onBeleg ? 'klickbar' : ''} onClick={onBeleg && (() => onBeleg(r.id))}>
                  {onWaehlen && <td className="wahl" onClick={(e) => e.stopPropagation()}><label><input type="checkbox" className="kasten" checked={gewaehlt.has(r.id)} onChange={() => onWaehlen(r.id)} aria-label={`${referenz(r)} auswählen`} /></label></td>}
                  <td className="fest">{referenz(r)}</td><td className="fest">{kurz(r.datum)}</td><td className="zahl">{r.seiten || ''}</td><td>{r.aussteller}</td>
                  <td>{r.hashtags.map((t) => `#${t}`).join(' ')}</td>
                  <td className="kommentar" colSpan="2">{r.kommentar}</td>
                  <td className="fest">{r.stbDatum ? kurz(r.stbDatum) : '–'}</td>
                  <td className="zahl">{r.betrag == null ? 'fehlt' : fmtBetrag(r.betrag)}</td>
                </tr>
              ))}
              <tr className="zwischensumme"><td colSpan={breit}>Summe {s.name}</td><td className="zahl">{fmtBetrag(s.summe)}</td></tr>
            </tbody>
          ))}
          <tfoot><tr><td colSpan={breit}>Gesamt</td><td className="zahl">{fmtBetrag(a.summe)}</td></tr></tfoot>
        </table>
      )}
    </div>
  )
}

export default function Steuer() {
  const { rechnungen, setRechnungen, tagsVon, settings, setSettings, kategorieVon, kommentarVon, seitenVon } = useData()
  const tags = useMemo(() => alleTags(rechnungen, tagsVon).map((t) => t.name), [rechnungen, tagsVon])
  const jahre = useMemo(() => [...new Set(rechnungen.filter((r) => r.datum).map((r) => r.datum.slice(0, 4)))].sort().reverse(), [rechnungen])
  const [jahr, setJahr] = useState(() => jahre[0] || '')
  const [upload, setUpload] = useState('') // '' alle, 'offen' ohne Upload-Datum, 'hoch' mit
  const [stellerWahl, setSteller] = useState('')
  const [kategorieWahl, setKategorie] = useState('')
  const [sort, setSort] = useState(null) // { spalte, auf }; ohne Auswahl nach Datum
  const [detail, setDetail] = useState(null)
  const [busy, setBusy] = useState(null)
  const [meldung, setMeldung] = useState(null)
  const [ids, setIds] = useState(() => new Set()) // für den Steuerberater angekreuzt
  const [bereich, setBereich] = useState({ von: '', bis: '', basis: 'datum', nurNeue: true })
  const [hochAm, setHochAm] = useState(() => new Date().toLocaleDateString('sv-SE'))

  const gespeichert = settings.steuerTags || []
  const wahl = tags.filter((t) => gespeichert.some((g) => g.toLowerCase() === t.toLowerCase()))
  const waehlen = (neu) => setSettings({ ...settings, steuerTags: neu })
  // Seitenzahl mitgeben (für Tabelle, Ausdruck, CSV und Inventarliste)
  const voll = steuerAufstellung(rechnungen.map((r) => ({ ...r, seiten: seitenVon(r) })), tagsVon, wahl, jahr, kategorieVon, kommentarVon)
  const werte = (feld) => [...new Set(voll.belege.map((r) => r[feld]))].sort((x, y) => x.localeCompare(y, 'de'))
  const stellerListe = werte('aussteller'), kategorieListe = werte('kategorie')
  // eine Auswahl, die es z. B. nach Jahreswechsel nicht mehr gibt, gilt nicht
  const steller = stellerListe.includes(stellerWahl) ? stellerWahl : ''
  const kategorie = kategorieListe.includes(kategorieWahl) ? kategorieWahl : ''
  const passt = (r) => (!upload || !!r.stbDatum === (upload === 'hoch')) && (!steller || r.aussteller === steller) && (!kategorie || r.kategorie === kategorie)
  const nur = [steller, kategorie].filter(Boolean).join(', ')
  const gefiltert = upload || steller || kategorie ? { ...voll, ...zusammenfassen(voll.belege.filter(passt)) } : voll
  // Sortierung gilt je Kategorie und auch für Ausdruck, CSV und Inventarliste
  const a = sort ? { ...gefiltert, ...zusammenfassen(gefiltert.abschnitte.flatMap((x) => sortiere(x.zeilen, SPALTEN[sort.spalte], sort.auf))) } : gefiltert
  // Angekreuzte Belege: nur diese gehen in Export und Ausdruck; ohne Auswahl alle
  const ausgewaehlt = a.belege.filter((r) => ids.has(r.id))
  const export_ = ausgewaehlt.length ? { ...a, ...zusammenfassen(ausgewaehlt) } : a
  const waehleBeleg = (id) => setIds((alt) => { const n = new Set(alt); if (!n.delete(id)) n.add(id); return n })

  function markieren() {
    const treffer = imBereich(a.belege, bereich)
    setIds(new Set(treffer.map((r) => r.id)))
    setMeldung(`${treffer.length} Beleg(e) angekreuzt.`)
  }

  // Upload-Datum vermerken (mit der Referenz, unter der hochgeladen wurde) bzw. wieder entfernen
  function vermerken(datum) {
    const je = new Map(ausgewaehlt.map((r) => [r.id, datum ? { stbDatum: datum, stbReferenz: referenz(r) } : { stbDatum: undefined, stbReferenz: undefined }]))
    setRechnungen((l) => l.map((r) => (je.has(r.id) ? { ...r, ...je.get(r.id) } : r)))
    setMeldung(datum ? `${je.size} Beleg(e) als hochgeladen am ${fmtDatum(datum)} vermerkt.` : `Vermerk bei ${je.size} Beleg(en) entfernt.`)
    setIds(new Set())
  }

  async function paket() {
    setMeldung(null); setBusy('Bereite vor …')
    try { setMeldung(await paketHerunterladen(export_.belege, jahr, wahl, setBusy)) }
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
        <label>
          Hochgeladen
          <select value={upload} onChange={(e) => setUpload(e.target.value)}>
            <option value="">Alle</option>
            <option value="offen">Noch nicht</option>
            <option value="hoch">Bereits hochgeladen</option>
          </select>
        </label>
        <label>
          Rechnungssteller
          <select value={steller} onChange={(e) => setSteller(e.target.value)}>
            <option value="">Alle</option>
            {stellerListe.map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label>
          Steuerkategorie
          <select value={kategorie} onChange={(e) => setKategorie(e.target.value)}>
            <option value="">Alle</option>
            {kategorieListe.map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        <div className="steuer-knoepfe">
          <button onClick={paket} disabled={!!busy || !a.belege.length}>{ausgewaehlt.length ? `${ausgewaehlt.length} ausgewählte` : 'Belege'} + Inventarliste (ZIP)</button>
          <button onClick={() => window.print()} disabled={!a.belege.length}>Drucken / als PDF sichern</button>
          <button onClick={() => csvHerunterladen(export_.belege, jahr)} disabled={!a.belege.length}>CSV für Excel/Numbers</button>
        </div>
        <TagFilter tags={tags} wahl={wahl} onChange={waehlen} leer="Alle Belege mit Steuerkategorie" />
        {!tags.length && <span>Noch keine Hashtags vergeben. Du kannst sie in einer Rechnung oder beim Rechnungssteller eintragen.</span>}
      </div>

      {a.belege.length > 0 && (
        <div className="steuer-leiste stb">
          <strong>Für den Steuerberater</strong>
          <div className="stb-reihe">
            <label>Zeitraum nach<select value={bereich.basis} onChange={(e) => setBereich({ ...bereich, basis: e.target.value })}><option value="datum">Rechnungsdatum</option><option value="erfasst">Erfasst in der App</option></select></label>
            <div className="feld">von<DatumFeld label="von" wert={bereich.von} onChange={(von) => setBereich({ ...bereich, von })} /></div>
            <div className="feld">bis<DatumFeld label="bis" wert={bereich.bis} onChange={(bis) => setBereich({ ...bereich, bis })} /></div>
          </div>
          <div className="stb-reihe">
            <label className="haken"><input type="checkbox" className="kasten" checked={bereich.nurNeue} onChange={(e) => setBereich({ ...bereich, nurNeue: e.target.checked })} />nur noch nicht hochgeladene</label>
            <div className="steuer-knoepfe">
              <button onClick={markieren}>Ankreuzen</button>
              <button onClick={() => setIds(new Set())} disabled={!ausgewaehlt.length}>Auswahl aufheben</button>
            </div>
          </div>
          <span className="stb-stand">{ausgewaehlt.length ? `${ausgewaehlt.length} ausgewählt · ${fmtBetrag(export_.summe)} – ZIP, Druck und CSV enthalten nur diese.` : 'Nichts angekreuzt – der Export enthält alle Belege.'}</span>
          <div className="stb-reihe trenner">
            <div className="feld">Hochgeladen am<DatumFeld label="Hochgeladen am" wert={hochAm} onChange={setHochAm} /></div>
            <div className="steuer-knoepfe">
              <button onClick={() => vermerken(hochAm)} disabled={!hochAm || !ausgewaehlt.length}>Als hochgeladen vermerken</button>
              <button onClick={() => vermerken(null)} disabled={!ausgewaehlt.some((r) => r.stbDatum)}>Vermerk entfernen</button>
            </div>
          </div>
        </div>
      )}

      {(busy || meldung) && <p className="steuer-meldung" role="status">{busy || meldung}</p>}

      {(a.ohneBetrag > 0 || a.zuPruefen > 0) && (
        <p className="steuer-hinweis">
          {a.ohneBetrag > 0 && <>Bei {a.ohneBetrag} Beleg(en) fehlt der Betrag, die Summen sind entsprechend unvollständig. </>}
          {a.zuPruefen > 0 && <>{a.zuPruefen} steuerrelevante Rechnung(en) stehen noch unter „Zu prüfen“ und sind nicht enthalten.</>}
        </p>
      )}

      {wahl.length || voll.belege.length ? (
        <>
          <Blatt a={a} jahr={jahr} upload={upload} nur={nur} onBeleg={setDetail} gewaehlt={ids} onWaehlen={waehleBeleg} sort={sort} onSort={setSort} />
          {createPortal(<div className="print-view"><Blatt a={export_} jahr={jahr} upload={upload} nur={nur} sort={sort} /></div>, document.body)}
        </>
      ) : <p className="steuer-hinweis">Wähle oben einen Hashtag oder trage bei Rechnungen eine Steuerkategorie ein.</p>}
      {detail && <Detail id={detail} onClose={() => setDetail(null)} />}
    </div>
  )
}
