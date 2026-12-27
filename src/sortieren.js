// Tabellen nach einer Spalte sortieren; leere Werte stehen immer am Ende
export function sortiere(liste, wert, auf = true) {
  const leer = (v) => v == null || v === ''
  return [...liste].sort((a, b) => {
    const x = wert(a), y = wert(b)
    if (leer(x) || leer(y)) return leer(x) - leer(y)
    const d = typeof x === 'number' ? x - y : x.localeCompare(y, 'de', { numeric: true })
    return auf ? d : -d
  })
}

// Antippen derselben Spalte dreht die Richtung um
export const naechste = (sort, spalte) => ({ spalte, auf: sort?.spalte === spalte ? !sort.auf : true })
