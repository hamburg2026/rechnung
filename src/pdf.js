// PDF lesen, E-Rechnung finden, Seiten anzeigen und Scans per Texterkennung lesen –
// alles im Browser. Bibliotheken kommen von der eigenen Adresse (siehe scripts/kopiere-bibliotheken.mjs).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { zeilenBilden, eRechnungAusDokument, erkenne } from './erkennung'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
const url = (p) => new URL(p, document.baseURI).href

export function ladePdf(buffer) {
  // pdf.js übernimmt den Puffer – deshalb eine Kopie übergeben
  return pdfjs.getDocument({
    data: new Uint8Array(buffer.slice(0)),
    standardFontDataUrl: url('pdfjs/standard_fonts/'),
    isEvalSupported: false,
  }).promise
}

export async function sha256(buffer) {
  const h = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('')
}

export const MAX_SEITEN_TEXT = 40, MAX_SEITEN_OCR = 12

async function pdfText(pdf, maxSeiten = MAX_SEITEN_TEXT) {
  const teile = []
  for (let i = 1; i <= Math.min(pdf.numPages, maxSeiten); i++) {
    const seite = await pdf.getPage(i)
    const inhalt = await seite.getTextContent()
    teile.push(zeilenBilden(inhalt.items.filter((it) => 'str' in it).map((it) => ({
      x: it.transform[4], y: it.transform[5], w: it.width, h: it.height || Math.abs(it.transform[3]) || 10, s: it.str,
    }))))
    seite.cleanup()
  }
  return teile.join('\n')
}

async function eRechnung(pdf) {
  try {
    const anh = await pdf.getAttachments()
    for (const a of Object.values(anh || {})) {
      if (!/\.xml$/i.test(a.filename || '')) continue
      const doc = new DOMParser().parseFromString(new TextDecoder().decode(a.content), 'application/xml')
      if (doc.getElementsByTagName('parsererror').length) continue
      const r = eRechnungAusDokument(doc)
      if (r.eDatum || r.eAussteller || r.eBetrag) return r
    }
  } catch { /* keine Anhänge */ }
  return { eDatum: null, eAussteller: null, eBetrag: null, ePositionen: null }
}

// --- Texterkennung (Tesseract, lokal im Browser) ---------------------------
let ocrWorker = null, ocrTimer = null
async function holeOcr() {
  clearTimeout(ocrTimer)
  if (!ocrWorker) {
    const { createWorker } = await import('tesseract.js')
    ocrWorker = createWorker('deu', 1, {
      workerPath: url('ocr/worker.min.js'),
      corePath: url('ocr/'),
      langPath: url('ocr'),
      gzip: true,
      // Worker direkt von der eigenen Adresse laden (nicht als Blob), damit der Offline-Speicher greift
      workerBlobURL: false,
      logger: () => {},
    })
  }
  return ocrWorker
}
function ocrSpaeterBeenden() {
  clearTimeout(ocrTimer)
  ocrTimer = setTimeout(async () => { const w = ocrWorker; ocrWorker = null; if (w) (await w).terminate() }, 60000)
}

export async function seiteAufCanvas(seite, skala, canvas = document.createElement('canvas')) {
  const vp = seite.getViewport({ scale: skala })
  canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  await seite.render({ canvasContext: ctx, viewport: vp }).promise
  return canvas
}

async function ocrText(pdf, fortschritt, maxSeiten = MAX_SEITEN_OCR) {
  const worker = await holeOcr()
  const teile = []
  try {
    for (let i = 1; i <= Math.min(pdf.numPages, maxSeiten); i++) {
      fortschritt?.(`Texterkennung Seite ${i} von ${Math.min(pdf.numPages, maxSeiten)} …`)
      const seite = await pdf.getPage(i)
      const canvas = await seiteAufCanvas(seite, 2.5)
      const { data } = await (await worker).recognize(canvas)
      teile.push(data.text)
      canvas.width = canvas.height = 0
      seite.cleanup()
    }
  } finally { ocrSpaeterBeenden() }
  return teile.join('\n')
}

// Liest eine PDF vollständig aus: Text (ggf. per OCR) und E-Rechnungsdaten
export async function liesPdf(buffer, fortschritt, { ocr = true, ocrSeiten = MAX_SEITEN_OCR } = {}) {
  const pdf = await ladePdf(buffer)
  try {
    const e = await eRechnung(pdf)
    fortschritt?.('Lese Text …')
    let text = await pdfText(pdf), quelle = 'PDF-Text'
    if (ocr && text.replace(/\s/g, '').length < 40) {
      text = await ocrText(pdf, fortschritt, ocrSeiten)
      quelle = 'Texterkennung'
    }
    const textSeiten = Math.min(pdf.numPages, quelle === 'PDF-Text' ? MAX_SEITEN_TEXT : ocrSeiten)
    return { text, quelle, seiten: pdf.numPages, textSeiten, ...e }
  } finally { pdf.destroy() }
}

export async function analysiere(buffer, regeln, fortschritt) {
  const gelesen = await liesPdf(buffer, fortschritt)
  return { ...gelesen, ...erkenne(gelesen, regeln) }
}
