// Rechnungen hinzufügen, Mac-Ablage übernehmen und „Zu prüfen“ erneut prüfen
import { useCallback, useRef } from 'react'
import { useData } from './DataContext'
import { sha256, liesPdf } from './pdf'
import { erkenne, ausAblagePfad, findeBetrag } from './erkennung'
import { pdfSpeichern, pdfLaden } from './db'
import { lsGet } from './lsGet'

const istPdf = (buf) => { const b = new Uint8Array(buf, 0, Math.min(1024, buf.byteLength)); return new TextDecoder().decode(b).includes('%PDF') }

export function useAktionen() {
  const { regeln, setRechnungen, merkeText, aendern, texte } = useData()
  const regelnRef = useRef(regeln); regelnRef.current = regeln

  // dateien: [{ file, pfad? }] – pfad = Pfad innerhalb einer übernommenen Mac-Ablage
  const hinzufuegen = useCallback(async (dateien, melden) => {
    const vorhanden = new Map(lsGet('rechnungen', []).map((r) => [r.id, r]))
    const bekannt = new Set(vorhanden.keys())
    const imImport = new Map()
    const beschreibe = (id) => {
      const r = vorhanden.get(id)
      if (r) return r.status === 'sortiert' ? `${r.aussteller} · ${r.datum.split('-').reverse().join('.')}` : `${r.dateiname} (zu prüfen)`
      return imImport.has(id) ? `${imImport.get(id)} aus diesem Import` : 'einer vorhandenen Rechnung'
    }
    const ergebnisse = []
    for (let i = 0; i < dateien.length; i++) {
      const { file, pfad } = dateien[i]
      const zeile = { name: pfad || file.name, status: 'läuft', info: 'Lese …' }
      const melde = (info) => melden?.(i, { ...zeile, info })
      melde('Lese …')
      try {
        const buf = await file.arrayBuffer()
        if (!istPdf(buf)) { ergebnisse[i] = { ...zeile, status: 'fehler', info: 'keine PDF-Datei' }; melden?.(i, ergebnisse[i]); continue }
        const id = await sha256(buf)
        if (bekannt.has(id)) { ergebnisse[i] = { ...zeile, status: 'doppelt', info: `gleicher Inhalt wie ${beschreibe(id)}`, id }; melden?.(i, ergebnisse[i]); continue }
        bekannt.add(id); imImport.set(id, pfad || file.name)
        const ablage = pfad ? ausAblagePfad(pfad) : null
        if (ablage?.sonder && ablage.sonder !== '_Prüfen') { ergebnisse[i] = { ...zeile, status: 'doppelt', info: `liegt im Ordner ${ablage.sonder} – nicht übernommen` }; melden?.(i, ergebnisse[i]); continue }
        let rec
        if (ablage && !ablage.sonder && ablage.datum && ablage.aussteller) {
          // Bereits abgelegte Rechnung: Ordner = Rechnungssteller, Dateianfang = Datum
          const g = await liesPdf(buf, melde).catch(() => ({ text: '', quelle: 'PDF-Text' }))
          await merkeText(id, g.text || '')
          const b = g.eBetrag ?? findeBetrag(g.text || '').betrag
          rec = { datum: ablage.datum, aussteller: ablage.aussteller, status: 'sortiert', hinweis: 'aus Mac-Ablage übernommen', quelle: 'Mac-Ablage', seiten: g.seiten,
            betrag: b, betragQuelle: b == null ? null : g.eBetrag != null ? 'E-Rechnung' : 'Text', eBetrag: g.eBetrag ?? null }
        } else {
          const g = await liesPdf(buf, melde)
          await merkeText(id, g.text)
          const e = erkenne(g, regelnRef.current)
          // Aus der Mac-Ablage: Ordnername = Rechnungssteller, Dateianfang = Datum – beides hat Vorrang
          if (ablage && !ablage.sonder && (ablage.aussteller || ablage.datum)) {
            if (ablage.aussteller) e.aussteller = ablage.aussteller
            if (ablage.datum) e.datum = ablage.datum
            e.status = e.datum && e.aussteller ? 'sortiert' : 'pruefen'
            e.hinweis = `${ablage.aussteller ? 'Rechnungssteller aus Ordner' : 'Datum aus Dateiname'}; ${e.hinweis}`
          }
          rec = { ...e, quelle: g.quelle, seiten: g.seiten, eDatum: g.eDatum, eAussteller: g.eAussteller, eBetrag: g.eBetrag ?? null }
        }
        await pdfSpeichern(id, buf)
        const r = { id, dateiname: file.name, groesse: buf.byteLength, hinzugefuegt: Date.now(), manuell: false, ...rec }
        setRechnungen((l) => (l.some((x) => x.id === id) ? l : [...l, r]))
        ergebnisse[i] = { ...zeile, status: r.status, info: r.status === 'sortiert' ? `${r.datum} · ${r.aussteller}` : r.hinweis, id }
      } catch (err) {
        ergebnisse[i] = { ...zeile, status: 'fehler', info: err.message || String(err) }
      }
      melden?.(i, ergebnisse[i])
    }
    return ergebnisse
  }, [setRechnungen, merkeText])

  // Alle Rechnungen in „Zu prüfen“ mit den aktuellen Regeln neu bewerten
  const erneutPruefen = useCallback(async (melden) => {
    const offen = lsGet('rechnungen', []).filter((r) => r.status === 'pruefen' && !r.manuell)
    let sortiert = 0
    for (let i = 0; i < offen.length; i++) {
      const r = offen[i]
      melden?.(`Prüfe ${i + 1} von ${offen.length} …`)
      let text = texte.get(r.id)
      if (text == null || text.replace(/\s/g, '').length < 40) {
        const buf = await pdfLaden(r.id)
        if (!buf) continue
        try { const g = await liesPdf(buf, melden); text = g.text; await merkeText(r.id, text) } catch { continue }
      }
      const e = erkenne({ text, eDatum: r.eDatum, eAussteller: r.eAussteller, eBetrag: r.eBetrag }, regelnRef.current)
      if (e.status === 'sortiert') sortiert++
      const betragNeu = r.betragQuelle === 'manuell' ? {} : { betrag: e.betrag, betragQuelle: e.betragQuelle }
      aendern(r.id, { datum: e.datum, aussteller: e.aussteller, status: e.status, hinweis: e.hinweis, ...betragNeu })
    }
    return { geprueft: offen.length, sortiert }
  }, [texte, merkeText, aendern])

  // Beträge für ältere Rechnungen aus dem gespeicherten Text nachtragen (ohne Texterkennung)
  const betraegeNachtragen = useCallback(() => {
    let n = 0
    setRechnungen((l) => l.map((r) => {
      if (r.betrag !== undefined) return r
      const t = texte.get(r.id)
      if (t == null) return r
      const b = findeBetrag(t).betrag
      n++
      return { ...r, betrag: b, betragQuelle: b == null ? null : 'Text' }
    }))
    return n
  }, [setRechnungen, texte])

  // Fehlende Beträge ermitteln – liest Scans ohne Text per Texterkennung nach
  const betraegeErmitteln = useCallback(async (melden, abbruch) => {
    const offen = lsGet('rechnungen', []).filter((r) => r.betrag == null && r.betragQuelle !== 'manuell')
    let gefunden = 0, i = 0
    for (const r of offen) {
      if (abbruch?.current) break
      i++
      const melde = (t) => melden?.(`${i} von ${offen.length}: ${r.aussteller || r.dateiname}${t ? ` – ${t}` : ''}`)
      melde('')
      let text = texte.get(r.id), eBetrag = r.eBetrag ?? null
      if (text == null || text.replace(/\s/g, '').length < 40) {
        const buf = await pdfLaden(r.id)
        if (!buf) continue
        try {
          const g = await liesPdf(buf, melde)
          text = g.text; eBetrag = g.eBetrag ?? eBetrag
          await merkeText(r.id, text)
        } catch { continue }
      }
      const b = eBetrag ?? findeBetrag(text || '').betrag
      if (b != null) gefunden++
      aendern(r.id, { betrag: b, betragQuelle: b == null ? null : eBetrag != null ? 'E-Rechnung' : 'Text', eBetrag })
    }
    return { geprueft: i, gefunden, gesamt: offen.length }
  }, [texte, merkeText, aendern])

  return { hinzufuegen, erneutPruefen, betraegeNachtragen, betraegeErmitteln }
}
