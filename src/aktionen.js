// Rechnungen hinzufügen, Mac-Ablage übernehmen und „Zu prüfen“ erneut prüfen
import { useCallback, useRef } from 'react'
import { useData } from './DataContext'
import { sha256, liesPdf, MAX_SEITEN_TEXT, MAX_SEITEN_OCR } from './pdf'
import { erkenne, ausAblagePfad, findeBetrag, findePositionen, POS_REGELSTAND } from './erkennung'
import { pdfSpeichern, pdfLaden } from './db'
import { lsGet } from './lsGet'
import { vorgaben } from './vorgaben'

const istPdf = (buf) => { const b = new Uint8Array(buf, 0, Math.min(1024, buf.byteLength)); return new TextDecoder().decode(b).includes('%PDF') }

// Schalter unter „Hinzufügen“: bei Scans nur die erste Seite per Texterkennung lesen (gilt je Gerät)
const scanOption = () => (lsGet('ocrNurSeite1', false) ? { ocrSeiten: 1 } : {})

export function useAktionen() {
  const { regeln, setRechnungen, merkeText, aendern, texte, tagsVon } = useData()
  const regelnRef = useRef(regeln); regelnRef.current = regeln
  // Tags, Steuerkategorie und Kommentar wie bei der Mehrzahl der früheren Belege
  const mitVorgaben = useCallback((r) => {
    if (r.status !== 'sortiert') return {}
    const regel = regelnRef.current.find((x) => x.name.toLowerCase() === r.aussteller.toLowerCase())
    return vorgaben(r, lsGet('rechnungen', []), regel, tagsVon)
  }, [tagsVon])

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
          const g = await liesPdf(buf, melde, scanOption()).catch(() => ({ text: '', quelle: 'PDF-Text' }))
          await merkeText(id, g.text || '')
          const b = g.eBetrag ?? findeBetrag(g.text || '').betrag
          const regel = regelnRef.current.find((x) => x.name.toLowerCase() === ablage.aussteller.toLowerCase())
          const pos = g.ePositionen?.length ? g.ePositionen : regel?.positionen ? findePositionen(g.text || '') : undefined
          rec = { datum: ablage.datum, aussteller: ablage.aussteller, status: 'sortiert', hinweis: 'aus Mac-Ablage übernommen', quelle: g.quelle === 'Texterkennung' ? 'Texterkennung' : 'Mac-Ablage', seiten: g.seiten, textSeiten: g.textSeiten,
            betrag: b, betragQuelle: b == null ? null : g.eBetrag != null ? 'E-Rechnung' : 'Text', eBetrag: g.eBetrag ?? null,
            ...(pos ? { positionen: pos, positionenQuelle: g.ePositionen?.length ? 'E-Rechnung' : 'Text', positionenStand: POS_REGELSTAND, ePositionen: g.ePositionen || null } : {}) }
        } else {
          const g = await liesPdf(buf, melde, scanOption())
          await merkeText(id, g.text)
          const e = erkenne(g, regelnRef.current)
          // Aus der Mac-Ablage: Ordnername = Rechnungssteller, Dateianfang = Datum – beides hat Vorrang
          if (ablage && !ablage.sonder && (ablage.aussteller || ablage.datum)) {
            if (ablage.aussteller) e.aussteller = ablage.aussteller
            if (ablage.datum) e.datum = ablage.datum
            e.status = e.datum && e.aussteller ? 'sortiert' : 'pruefen'
            e.hinweis = `${ablage.aussteller ? 'Rechnungssteller aus Ordner' : 'Datum aus Dateiname'}; ${e.hinweis}`
          }
          rec = { ...e, quelle: g.quelle, seiten: g.seiten, textSeiten: g.textSeiten, eDatum: g.eDatum, eAussteller: g.eAussteller, eBetrag: g.eBetrag ?? null, ePositionen: g.ePositionen || null }
        }
        await pdfSpeichern(id, buf)
        const r = { id, dateiname: file.name, groesse: buf.byteLength, hinzugefuegt: Date.now(), manuell: false, ...rec, textSeiten: rec.textSeiten }
        const fertig = { ...r, ...mitVorgaben(r) }
        setRechnungen((l) => (l.some((x) => x.id === id) ? l : [...l, fertig]))
        ergebnisse[i] = { ...zeile, status: r.status, info: r.status === 'sortiert' ? `${r.datum} · ${r.aussteller}` : r.hinweis, id }
      } catch (err) {
        ergebnisse[i] = { ...zeile, status: 'fehler', info: err.message || String(err) }
      }
      melden?.(i, ergebnisse[i])
    }
    return ergebnisse
  }, [setRechnungen, merkeText, mitVorgaben])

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
        try { const g = await liesPdf(buf, melden, scanOption()); text = g.text; await merkeText(r.id, text) } catch { continue }
      }
      const e = erkenne({ text, eDatum: r.eDatum, eAussteller: r.eAussteller, eBetrag: r.eBetrag, ePositionen: r.ePositionen }, regelnRef.current)
      if (e.status === 'sortiert') sortiert++
      const betragNeu = r.betragQuelle === 'manuell' ? {} : { betrag: e.betrag, betragQuelle: e.betragQuelle }
      const posNeu = e.positionen && !['manuell', 'entfernt'].includes(r.positionenQuelle) ? { positionen: e.positionen, positionenQuelle: e.positionenQuelle, positionenStand: POS_REGELSTAND } : {}
      aendern(r.id, { datum: e.datum, aussteller: e.aussteller, status: e.status, hinweis: e.hinweis, ...betragNeu, ...posNeu, ...mitVorgaben({ ...r, aussteller: e.aussteller, status: e.status }) })
    }
    return { geprueft: offen.length, sortiert }
  }, [texte, merkeText, aendern, mitVorgaben])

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
      let text = texte.get(r.id), eBetrag = r.eBetrag ?? null, gelesen = {}
      if (text == null || text.replace(/\s/g, '').length < 40) {
        const buf = await pdfLaden(r.id)
        if (!buf) continue
        try {
          const g = await liesPdf(buf, melde)
          text = g.text; eBetrag = g.eBetrag ?? eBetrag; gelesen = { textSeiten: g.textSeiten, seiten: g.seiten }
          await merkeText(r.id, text)
        } catch { continue }
      }
      const b = eBetrag ?? findeBetrag(text || '').betrag
      if (b != null) gefunden++
      aendern(r.id, { betrag: b, betragQuelle: b == null ? null : eBetrag != null ? 'E-Rechnung' : 'Text', eBetrag, ...gelesen })
    }
    return { geprueft: i, gefunden, gesamt: offen.length }
  }, [texte, merkeText, aendern])

  // Text einer Rechnung holen – gespeichert oder (bei Scans) per Texterkennung
  const textVon = useCallback(async (r, melde) => {
    let text = texte.get(r.id), e = { ePositionen: r.ePositionen || null }
    if (text == null || text.replace(/\s/g, '').length < 40) {
      const buf = await pdfLaden(r.id)
      if (!buf) return null
      const g = await liesPdf(buf, melde)
      text = g.text; e = { ePositionen: g.ePositionen || null }
      await merkeText(r.id, text)
      aendern(r.id, { textSeiten: g.textSeiten, seiten: g.seiten })
    }
    return { text, ...e }
  }, [texte, merkeText, aendern])

  // Einzelpositionen einer Rechnung erkennen (unabhängig vom Schalter beim Rechnungssteller)
  const positionenErkennen = useCallback(async (r, melde) => {
    const t = await textVon(r, melde)
    if (!t) return null
    const pos = t.ePositionen?.length ? t.ePositionen : findePositionen(t.text)
    aendern(r.id, { positionen: pos, positionenQuelle: t.ePositionen?.length ? 'E-Rechnung' : 'Text', positionenStand: POS_REGELSTAND, ePositionen: t.ePositionen || null })
    return pos
  }, [textVon, aendern])

  // Für alle Rechnungen eines Rechnungsstellers Positionen nachtragen (nicht manuell bearbeitete)
  const positionenNachtragen = useCallback(async (name, melden, abbruch) => {
    const offen = lsGet('rechnungen', []).filter((r) => r.aussteller?.toLowerCase() === name.toLowerCase() && r.positionenQuelle !== 'manuell' && !r.positionen?.length)
    let mit = 0, i = 0
    for (const r of offen) {
      if (abbruch?.current) break
      i++
      try {
        const pos = await positionenErkennen(r, (t) => melden?.(`${i} von ${offen.length}${t ? ` – ${t}` : ''}`))
        if (pos?.length) mit++
      } catch { /* nächste */ }
      melden?.(`${i} von ${offen.length}`)
    }
    return { geprueft: i, mit }
  }, [positionenErkennen])

  // Mehrseitige Rechnungen, deren Text früher nur teilweise gelesen wurde (max. 5 Seiten Text bzw. 3 Seiten Texterkennung)
  const teilweiseGelesen = useCallback((liste) => liste.filter((r) => {
    if (!r.seiten) return false
    const gelesen = r.textSeiten ?? 3
    return gelesen < Math.min(r.seiten, r.quelle === 'Texterkennung' ? MAX_SEITEN_OCR : MAX_SEITEN_TEXT)
  }), [])

  const vollstaendigLesen = useCallback(async (liste, melden, abbruch) => {
    let i = 0
    for (const r of liste) {
      if (abbruch?.current) break
      i++
      const buf = await pdfLaden(r.id)
      if (!buf) continue
      try {
        const g = await liesPdf(buf, (t) => melden?.(`${i} von ${liste.length}: ${r.aussteller || r.dateiname}${t ? ` – ${t}` : ''}`))
        await merkeText(r.id, g.text)
        const pos = r.positionenQuelle === 'Text' ? { positionen: findePositionen(g.text), positionenStand: POS_REGELSTAND } : {}
        aendern(r.id, { textSeiten: g.textSeiten, seiten: g.seiten, ...pos })
      } catch { /* nächste */ }
    }
    return i
  }, [merkeText, aendern])

  return { hinzufuegen, erneutPruefen, betraegeNachtragen, betraegeErmitteln, positionenErkennen, positionenNachtragen, teilweiseGelesen, vollstaendigLesen }
}
