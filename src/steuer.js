// Zusammenstellung steuerrelevanter Belege nach ausgewählten Hashtags
const klein = (s) => s.toLowerCase()
const cent = (liste) => liste.reduce((s, r) => s + Math.round((r.betrag || 0) * 100), 0) / 100

// eindeutige Referenz: steht im PDF-Namen, in der Inventarliste, im Ausdruck und in der CSV
export const referenz = (r) => `B${r.datum.slice(0, 4)}-${String(r.nr).padStart(3, '0')}`

export function steuerAufstellung(rechnungen, tagsVon, wahl, jahr) {
  const gewaehlt = new Set(wahl.map(klein))
  const passt = (r) => tagsVon(r).some((t) => gewaehlt.has(klein(t)))
  const treffer = rechnungen.filter(passt)
  // Belegnummern laufen nach Datum und sind in allen Abschnitten gleich
  const belege = treffer.filter((r) => r.status === 'sortiert' && (!jahr || r.datum.startsWith(jahr)))
    .sort((a, b) => a.datum.localeCompare(b.datum) || a.aussteller.localeCompare(b.aussteller, 'de'))
    .map((r, i) => ({ ...r, nr: i + 1, hashtags: tagsVon(r).filter((t) => gewaehlt.has(klein(t))) }))
  const abschnitte = wahl.map((name) => {
    const zeilen = belege.filter((r) => r.hashtags.some((t) => klein(t) === klein(name)))
    return { name, zeilen, summe: cent(zeilen) }
  })
  return {
    belege, abschnitte,
    summe: cent(belege), // jeder Beleg zählt hier nur einmal
    ohneBetrag: belege.filter((r) => r.betrag == null).length,
    zuPruefen: treffer.filter((r) => r.status !== 'sortiert').length,
    mehrfach: belege.filter((r) => r.hashtags.length > 1).length,
  }
}
