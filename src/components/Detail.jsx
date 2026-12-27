import { useEffect, useMemo, useRef, useState } from 'react'
import { useData } from '../DataContext'
import { pdfLaden } from '../db'
import { ladePdf, seiteAufCanvas, liesPdf } from '../pdf'
import { erkenne, ablageName, ablageOrdner } from '../erkennung'
import { groesse } from '../daten'
import { RegelEditor } from './Rechnungssteller'
import { Field, RecCard, fmtDatum, fmtBetrag, parseBetrag, betragText, seitenText } from './ui'
import { TagEingabe, alleTags, tagsZerlegen } from './Tags'
import Positionen from './Positionen'
import KategorieWahl from './KategorieWahl'
import DatumFeld from './DatumFeld'
import { vorgaben } from '../vorgaben'

function PdfSeiten({ buffer }) {
  const box = useRef(null)
  const [fehler, setFehler] = useState(null)
  const [seiten, setSeiten] = useState(0)
  useEffect(() => {
    if (!buffer) return
    let aus = false, pdf
    const el = box.current
    el.innerHTML = ''
    ;(async () => {
      try {
        pdf = await ladePdf(buffer)
        setSeiten(pdf.numPages)
        const breite = Math.max(300, el.clientWidth - 2)
        for (let i = 1; i <= Math.min(pdf.numPages, 20) && !aus; i++) {
          const seite = await pdf.getPage(i)
          const basis = seite.getViewport({ scale: 1 })
          const dpr = Math.min(window.devicePixelRatio || 1, 2)
          const canvas = await seiteAufCanvas(seite, (breite / basis.width) * dpr)
          canvas.style.width = '100%'
          if (!aus) el.appendChild(canvas)
          seite.cleanup()
        }
      } catch (e) { if (!aus) setFehler(e.message) }
    })()
    return () => { aus = true; pdf?.destroy() }
  }, [buffer])
  return (
    <div className="pdf-seiten">
      <div ref={box} />
      {seiten > 20 && <p className="small muted">Es werden die ersten 20 von {seiten} Seiten angezeigt.</p>}
      {fehler && <RecCard level="neutral">PDF kann nicht angezeigt werden: {fehler}</RecCard>}
    </div>
  )
}

export default function Detail({ id, onClose }) {
  const { rechnungen, regeln, aendern, entfernen, texte, merkeText, ausstellerLernen, tagsVon, tagsDesAusstellers, regelVon, kategorieVon, kommentarVon, seitenVon } = useData()
  const r = rechnungen.find((x) => x.id === id)
  const [buffer, setBuffer] = useState(undefined)
  const [datum, setDatum] = useState(r?.datum || '')
  const [aussteller, setAussteller] = useState(r?.aussteller || '')
  const [betrag, setBetrag] = useState(betragText(r?.betrag))
  const [regelOffen, setRegelOffen] = useState(false)
  const [busy, setBusy] = useState(null)
  const [meldung, setMeldung] = useState(null)
  const tagVorschlaege = useMemo(() => alleTags(rechnungen, tagsVon, regeln).map((t) => t.name), [rechnungen, tagsVon, regeln])
  const namen = useMemo(() => [...new Set([...regeln.map((x) => x.name), ...rechnungen.map((x) => x.aussteller).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'de')), [regeln, rechnungen])

  useEffect(() => { pdfLaden(id).then((b) => setBuffer(b || null)) }, [id])
  useEffect(() => { setDatum(r?.datum || ''); setAussteller(r?.aussteller || '') }, [r?.datum, r?.aussteller])
  useEffect(() => { setBetrag(betragText(r?.betrag)) }, [r?.betrag])
  useEffect(() => { const esc = (e) => e.key === 'Escape' && !regelOffen && onClose(); window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc) }, [onClose, regelOffen])

  if (!r) return null
  const betragNeu = parseBetrag(betrag)
  const betragGeaendert = !Number.isNaN(betragNeu) && betragNeu !== (r.betrag ?? null)
  const geaendert = datum !== (r.datum || '') || aussteller.trim() !== (r.aussteller || '') || betragGeaendert
  const name = r.status === 'sortiert' ? ablageName(r) : r.dateiname

  function speichern() {
    let a = aussteller.trim()
    if (/[\\/:*?"<>|]/.test(a)) { setMeldung({ level: 'neutral', text: 'Im Rechnungssteller sind \\ / : * ? " < > | nicht erlaubt.' }); return }
    if (Number.isNaN(betragNeu)) { setMeldung({ level: 'neutral', text: 'Der Betrag ist keine gültige Zahl (z. B. 39,95).' }); return }
    // gleiche Schreibweise wie in der Liste der Rechnungssteller verwenden
    const regel = regeln.find((x) => x.name.toLowerCase() === a.toLowerCase())
    if (regel) a = regel.name
    const ok = !!(datum && a)
    const zuordnungGeaendert = datum !== (r.datum || '') || a !== (r.aussteller || '')
    // wird der Beleg jetzt erst zugeordnet, übernimmt er die Vorgaben der früheren Belege
    const uebernahme = ok && r.status !== 'sortiert' ? vorgaben({ ...r, aussteller: a, status: 'sortiert' }, rechnungen, regelVon(a), tagsVon) : {}
    aendern(r.id, {
      ...uebernahme,
      ...(zuordnungGeaendert || r.status !== 'sortiert' ? { datum: datum || null, aussteller: a || null, status: ok ? 'sortiert' : 'pruefen', manuell: true, hinweis: ok ? 'manuell zugeordnet' : 'Datum oder Rechnungssteller fehlt' } : {}),
      ...(betragGeaendert ? { betrag: betragNeu, betragQuelle: betragNeu == null ? null : 'manuell' } : {}),
    })
    let gelernt = ''
    if (a && a !== (r.aussteller || '')) {
      const g = ausstellerLernen(a, texte.get(r.id) || '')
      if (g?.neu) gelernt = g.suchbegriffe.length ? ` „${a}“ wurde als Rechnungssteller angelegt (erkennt ihn künftig an: ${g.suchbegriffe.join(', ')}).` : ` „${a}“ wurde als Rechnungssteller angelegt – ohne Erkennungsmerkmal, weil auf der Rechnung nichts Eindeutiges stand. Unter „Rechnungssteller“ ergänzen.`
      else if (g) gelernt = ` Erkennungsmerkmale von „${a}“ ergänzt: ${g.suchbegriffe.join(', ')}.`
    }
    setAussteller(a)
    setMeldung({ level: 'good', text: (ok ? `Gespeichert: ${a}.` : 'Gespeichert – bleibt in „Zu prüfen“, bis Datum und Rechnungssteller eingetragen sind.') + gelernt })
  }

  async function neuErkennen() {
    setBusy('Lese Rechnung …'); setMeldung(null)
    try {
      const g = await liesPdf(buffer, setBusy)
      await merkeText(r.id, g.text)
      const e = erkenne(g, regeln)
      aendern(r.id, { ...e, manuell: false, quelle: g.quelle, seiten: g.seiten, textSeiten: g.textSeiten, eDatum: g.eDatum, eAussteller: g.eAussteller, eBetrag: g.eBetrag ?? null })
      const bt = e.betrag != null ? ` · ${fmtBetrag(e.betrag)}` : ' · kein Betrag gefunden'
      setMeldung({ level: e.status === 'sortiert' ? 'good' : 'neutral', text: e.status === 'sortiert' ? `Erkannt: ${fmtDatum(e.datum)} · ${e.aussteller}${bt}` : `Nicht eindeutig: ${e.hinweis}${bt}` })
    } catch (e) { setMeldung({ level: 'neutral', text: e.message }) } finally { setBusy(null) }
  }

  function herunterladen() {
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/pdf' }))
    const a = document.createElement('a'); a.href = url; a.download = name; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  function oeffnen() {
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/pdf' }))
    window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  async function loeschen() {
    if (!confirm('Diese Rechnung löschen? Sie wird auch auf anderen Geräten gelöscht, sobald abgeglichen wird.')) return
    await entfernen([r.id]); onClose()
  }

  return (
    <div className="detail-schleier" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="detail" role="dialog" aria-label={name}>
        <div className="detail-kopf">
          <div style={{ minWidth: 0 }}>
            <strong className="ellipsis">{r.status === 'sortiert' ? `${r.aussteller} · ${fmtDatum(r.datum)}` : r.dateiname}{r.betrag != null ? ` · ${fmtBetrag(r.betrag)}` : ''}</strong>
            <div className="small muted ellipsis">{r.status === 'sortiert' ? `${ablageOrdner(r)}/${name}` : 'Zu prüfen'} · {seitenVon(r) ? `${seitenText(seitenVon(r))} · ` : ''}{groesse(r.groesse)}</div>
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Schließen">✕</button>
        </div>
        <div className="detail-inhalt">
          <div className="detail-pdf">{buffer ? <PdfSeiten buffer={buffer} /> : <p className="muted small">{buffer === null ? 'PDF fehlt auf diesem Gerät – bitte über iCloud abgleichen.' : 'Lade …'}</p>}</div>
          <div className="detail-seite">
            {r.status === 'pruefen' && r.hinweis && <RecCard level="neutral">{r.hinweis}</RecCard>}
            <div className="form-grid" style={{ marginTop: '0.75rem' }}>
              <Field label="Rechnungsdatum"><input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} /></Field>
              <Field label="Rechnungssteller">
                <input list="aussteller-liste" value={aussteller} onChange={(e) => setAussteller(e.target.value)} placeholder="z. B. Telekom" />
                <datalist id="aussteller-liste">{namen.map((n) => <option key={n} value={n} />)}</datalist>
              </Field>
              <Field label="Gesamtbetrag (€)" hint={r.betragQuelle ? `aus ${r.betragQuelle === 'manuell' ? 'manueller Eingabe' : r.betragQuelle === 'E-Rechnung' ? 'den E-Rechnungsdaten' : 'dem Text'}` : r.betrag === null ? 'nicht gefunden – bitte eintragen' : undefined}>
                <input inputMode="decimal" value={betrag} onChange={(e) => setBetrag(e.target.value)} placeholder="z. B. 39,95" />
              </Field>
            </div>
            <div className="btn-row" style={{ marginTop: '0.75rem' }}>
              <button onClick={speichern} disabled={!geaendert && r.status === 'sortiert'}>Speichern</button>
              <button className="btn-secondary" onClick={() => setRegelOffen(true)}>Regel anlegen …</button>
            </div>
            <p className="field-hint" style={{ marginTop: '0.4rem' }}>„Regel anlegen“ sorgt dafür, dass künftige Rechnungen dieses Absenders automatisch erkannt werden.</p>
            {meldung && <div style={{ marginTop: '0.75rem' }}><RecCard level={meldung.level}>{meldung.text}</RecCard></div>}
            <h3 className="subhead">Steuerkategorie</h3>
            <KategorieWahl key={r.id} wert={kategorieVon(r)} onChange={(v) => aendern(r.id, { steuerkategorie: v || (regelVon(r.aussteller)?.steuerkategorie ? '' : undefined) })} />
            <h3 className="subhead">Beim Steuerberater hochgeladen am</h3>
            <DatumFeld label="Hochgeladen am" wert={r.stbDatum || ''}
              onChange={(v) => aendern(r.id, v ? { stbDatum: v } : { stbDatum: undefined, stbReferenz: undefined })} />
            <h3 className="subhead">Kommentar</h3>
            <textarea rows={2} key={`k-${r.id}`} defaultValue={kommentarVon(r)} aria-label="Kommentar"
              placeholder="z. B. Bürostuhl für die Praxis (erscheint in Steueraufstellung und Inventarliste)"
              onBlur={(e) => { const t = e.target.value.trim(); if (t !== kommentarVon(r)) aendern(r.id, { beschreibung: t || (regelVon(r.aussteller)?.kommentar ? '' : undefined) }) }} />
            <h3 className="subhead">Tags</h3>
            <TagEingabe tags={tagsVon(r)} geerbt={tagsDesAusstellers(r.aussteller)} vorschlaege={tagVorschlaege}
              onChange={(liste) => aendern(r.id, tagsZerlegen(liste, tagsDesAusstellers(r.aussteller)))} />
            <p className="field-hint" style={{ marginTop: '0.4rem' }}>
              {tagsDesAusstellers(r.aussteller).length > 0 && <>Gestrichelt umrandete Tags kommen vom Rechnungssteller „{r.aussteller}“ – hier entfernen gilt nur für diese Rechnung. </>}
              Werden sofort gespeichert. In der Liste nach <code>#Tag</code> suchen oder links filtern.
            </p>
            <Positionen r={r} />
            <h3 className="subhead">Datei</h3>
            <div className="btn-row">
              <button className="btn-secondary" onClick={herunterladen} disabled={!buffer}>⬇︎ Herunterladen</button>
              <button className="btn-secondary" onClick={oeffnen} disabled={!buffer}>↗ Öffnen</button>
              <button className="btn-secondary" onClick={neuErkennen} disabled={!buffer || !!busy}>↻ Neu erkennen</button>
            </div>
            {busy && <p className="small muted">⏳ {busy}</p>}
            <details className="erkannter-text">
              <summary>Erkannter Text anzeigen</summary>
              {texte.get(r.id)?.trim()
                ? <pre>{texte.get(r.id)}</pre>
                : <p className="small muted">Noch kein Text gelesen. „↻ Neu erkennen“ liest die Rechnung (bei Scans per Texterkennung).</p>}
            </details>
            <table className="mini-table" style={{ marginTop: '0.75rem' }}><tbody>
              <tr><td className="muted">Ursprünglicher Name</td><td className="ellipsis">{r.dateiname}</td></tr>
              <tr><td className="muted">Gelesen über</td><td>{r.quelle || '–'}{r.eDatum || r.eAussteller ? ' · E-Rechnung' : ''}</td></tr>
              <tr><td className="muted">Erkennung</td><td>{r.manuell ? 'manuell zugeordnet' : r.hinweis || '–'}</td></tr>
              <tr><td className="muted">Hinzugefügt</td><td>{r.hinzugefuegt ? new Date(r.hinzugefuegt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '–'}</td></tr>
            </tbody></table>
            <div style={{ marginTop: '1rem' }}><button className="link danger" onClick={loeschen}>Rechnung löschen</button></div>
          </div>
        </div>
      </div>
      {regelOffen && (
        <RegelEditor text={texte.get(r.id) || ''} eAussteller={r.eAussteller} vorschlagName={aussteller}
          regel={regeln.find((x) => x.name === aussteller.trim())}
          onClose={() => setRegelOffen(false)}
          onGespeichert={(neu) => { if (r.status === 'pruefen') { const { betrag: _b, betragQuelle: _q, ...e } = erkenne({ text: texte.get(r.id) || '', eDatum: r.eDatum, eAussteller: r.eAussteller, eBetrag: r.eBetrag }, regeln.filter((x) => x.id !== neu.id).concat(neu)); if (e.status === 'sortiert') { aendern(r.id, e); setMeldung({ level: 'good', text: `Mit der neuen Regel erkannt: ${fmtDatum(e.datum)} · ${e.aussteller}` }) } } }} />
      )}
    </div>
  )
}
