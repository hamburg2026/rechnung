// Steuerkategorie und Kommentar einer Rechnung sowie die Vorgaben für neue Belege
export const KATEGORIEN = ['Spende', 'Handwerkerleistung', 'Haushaltsnahe Dienstleistung', 'Versicherung', 'Werbungskosten', 'Betriebsausgabe', 'Krankheitskosten', 'Kinderbetreuung']

// Eigener Wert geht vor (auch ein bewusst leerer), sonst gilt der des Rechnungsstellers
export const kategorieMit = (r, regel) => r.steuerkategorie ?? regel?.steuerkategorie ?? ''
export const kommentarMit = (r, regel) => r.beschreibung ?? regel?.kommentar ?? ''

// Wert, den mehr als die Hälfte der Vorgänger trägt, sonst ''
function mehrheit(werte, anzahl) {
  const m = new Map()
  for (const w of werte) if (w) m.set(w, (m.get(w) || 0) + 1)
  return [...m.entries()].find(([, n]) => n * 2 > anzahl)?.[0] || ''
}

// Was ein neu erkannter Beleg von den früheren Belegen desselben Rechnungsstellers übernimmt.
// Vorgaben am Rechnungssteller gelten ohnehin und werden deshalb nicht kopiert.
export function vorgaben(neu, rechnungen, regel, tagsVon) {
  if (!neu.aussteller) return {}
  const name = neu.aussteller.toLowerCase()
  const frueher = rechnungen.filter((r) => r.id !== neu.id && r.status === 'sortiert' && r.aussteller?.toLowerCase() === name)
  const n = frueher.length
  if (!n) return {}
  const patch = {}

  const zahl = new Map()
  for (const r of frueher) for (const t of tagsVon(r)) {
    const k = t.toLowerCase()
    zahl.set(k, { name: zahl.get(k)?.name || t, n: (zahl.get(k)?.n || 0) + 1 })
  }
  const schon = new Set([...(neu.tags || []), ...(neu.tagsAus || []), ...(regel?.tags || [])].map((t) => t.toLowerCase()))
  const tags = [...zahl.entries()].filter(([k, x]) => x.n * 2 > n && !schon.has(k)).map(([, x]) => x.name)
  if (tags.length) patch.tags = [...(neu.tags || []), ...tags]

  if (neu.steuerkategorie === undefined && !regel?.steuerkategorie) {
    const k = mehrheit(frueher.map((r) => kategorieMit(r, regel)), n)
    if (k) patch.steuerkategorie = k
  }
  if (neu.beschreibung === undefined && !regel?.kommentar) {
    const k = mehrheit(frueher.map((r) => kommentarMit(r, regel)), n)
    if (k) patch.beschreibung = k
  }
  return patch
}
