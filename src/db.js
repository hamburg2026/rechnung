// PDFs und erkannte Texte liegen in IndexedDB (zu groß für localStorage).
// Die Rechnungsdaten selbst (Datum, Rechnungssteller …) liegen wie bei der Energie-App in localStorage.

const DB_NAME = 'rechnung', VERSION = 1
let dbPromise = null

function oeffne() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('pdf')) db.createObjectStore('pdf')
        if (!db.objectStoreNames.contains('text')) db.createObjectStore('text')
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return dbPromise
}

async function tx(store, modus, fn) {
  const db = await oeffne()
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, modus)
    const s = t.objectStore(store)
    let ergebnis
    const r = fn(s)
    if (r) r.onsuccess = () => { ergebnis = r.result }
    t.oncomplete = () => resolve(ergebnis)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error || new Error('Speichern abgebrochen – ist der Speicher voll?'))
  })
}

export const pdfSpeichern = (id, buffer) => tx('pdf', 'readwrite', (s) => s.put(buffer, id))
export const pdfLaden = (id) => tx('pdf', 'readonly', (s) => s.get(id))
export const textSpeichern = (id, text) => tx('text', 'readwrite', (s) => s.put(text, id))
export const textLaden = (id) => tx('text', 'readonly', (s) => s.get(id))
export const pdfIds = () => tx('pdf', 'readonly', (s) => s.getAllKeys())

export async function loeschen(ids) {
  if (!ids.length) return
  const db = await oeffne()
  await new Promise((resolve, reject) => {
    const t = db.transaction(['pdf', 'text'], 'readwrite')
    for (const id of ids) { t.objectStore('pdf').delete(id); t.objectStore('text').delete(id) }
    t.oncomplete = resolve; t.onerror = () => reject(t.error)
  })
}

export async function alleTexte() {
  const db = await oeffne()
  return new Promise((resolve, reject) => {
    const m = new Map()
    const req = db.transaction('text').objectStore('text').openCursor()
    req.onsuccess = () => { const c = req.result; if (c) { m.set(c.key, c.value); c.continue() } else resolve(m) }
    req.onerror = () => reject(req.error)
  })
}

export async function allesLeeren() {
  const db = await oeffne()
  await new Promise((resolve, reject) => {
    const t = db.transaction(['pdf', 'text'], 'readwrite')
    t.objectStore('pdf').clear(); t.objectStore('text').clear()
    t.oncomplete = resolve; t.onerror = () => reject(t.error)
  })
}

export async function speicherInfo() {
  try {
    const e = await navigator.storage?.estimate?.()
    const dauerhaft = await navigator.storage?.persisted?.()
    return { belegt: e?.usage ?? null, frei: e?.quota ?? null, dauerhaft: !!dauerhaft }
  } catch { return { belegt: null, frei: null, dauerhaft: false } }
}

// Bittet den Browser, die Daten nicht automatisch zu löschen
export async function dauerhaftAnfordern() {
  try { return await navigator.storage?.persist?.() } catch { return false }
}
