// Gesamtstand für Abgleich und Datensicherung – inklusive der PDFs (als Base64) und erkannter Texte.
import { lsGet } from './lsGet'
import { pdfLaden, pdfSpeichern, textLaden, textSpeichern, pdfIds, loeschen, allesLeeren } from './db'

export function zuBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
export const ausBase64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0)).buffer

export async function schnappschuss({ rechnungen = true, regeln = true, settings = true } = {}, fortschritt) {
  const d = { tombstones: lsGet('tombstones', []) }
  if (regeln) d.regeln = lsGet('regeln', [])
  if (settings) { const { deviceName, ...rest } = lsGet('settings', {}); d.settings = rest }
  if (rechnungen) {
    d.rechnungen = lsGet('rechnungen', [])
    d.dateien = {}; d.texte = {}
    let i = 0
    for (const r of d.rechnungen) {
      fortschritt?.(`Packe PDF ${++i} von ${d.rechnungen.length} …`)
      try {
        const pdf = await pdfLaden(r.id)
        if (pdf) d.dateien[r.id] = zuBase64(pdf)
      } catch (e) {
        throw new Error(`Die PDF „${r.dateiname}“ (${r.aussteller || 'ohne Rechnungssteller'}, ${r.datum || 'ohne Datum'}) lässt sich nicht lesen: ${e.message}`)
      }
      const t = await textLaden(r.id)
      if (t) d.texte[r.id] = t
    }
  }
  return d
}

// PDFs aus einer Datei übernehmen, die hier noch fehlen; nicht mehr benötigte entfernen
export async function dateienAbgleichen(rechnungen, quelle, fortschritt) {
  const vorhanden = new Set(await pdfIds())
  const noetig = new Set(rechnungen.map((r) => r.id))
  let neu = 0, fehlend = 0, i = 0
  for (const r of rechnungen) {
    if (vorhanden.has(r.id)) continue
    fortschritt?.(`Speichere PDF ${++i} …`)
    if (quelle.dateien?.[r.id]) { await pdfSpeichern(r.id, ausBase64(quelle.dateien[r.id])); neu++ } else fehlend++
    if (quelle.texte?.[r.id]) await textSpeichern(r.id, quelle.texte[r.id])
  }
  await loeschen([...vorhanden].filter((id) => !noetig.has(id)))
  return { neu, fehlend }
}

// Datensicherung zurückspielen (ersetzt die gewählten Bereiche)
export async function wiederherstellen(data, bereiche, fortschritt) {
  if (bereiche.rechnungen && data.rechnungen) {
    await allesLeeren()
    localStorage.setItem('rechnungen', JSON.stringify(data.rechnungen))
    await dateienAbgleichen(data.rechnungen, data, fortschritt)
  }
  if (bereiche.regeln && data.regeln) localStorage.setItem('regeln', JSON.stringify(data.regeln))
  if (bereiche.settings && data.settings) localStorage.setItem('settings', JSON.stringify({ ...lsGet('settings', {}), ...data.settings }))
  localStorage.setItem('tombstones', JSON.stringify([]))
  localStorage.setItem('localModifiedAt', JSON.stringify(Date.now()))
}

export const groesse = (b) => (b == null ? '–' : b >= 1e9 ? `${(b / 1e9).toFixed(1).replace('.', ',')} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`)
