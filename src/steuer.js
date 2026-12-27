// Steueraufstellung, gruppiert nach Kategorie: mit gewählten Hashtags zählen nur Belege mit diesen,
// ohne Auswahl alle Belege mit Steuerkategorie
export const OHNE = 'Ohne Steuerkategorie'
const klein = (s) => s.toLowerCase()
const cent = (liste) => liste.reduce((s, r) => s + Math.round((r.betrag || 0) * 100), 0) / 100

// eindeutige Referenz: steht im PDF-Namen, in der Inventarliste, im Ausdruck und in der CSV
export const referenz = (r) => `B${r.datum.slice(0, 4)}-${String(r.nr).padStart(3, '0')}`

export function steuerAufstellung(rechnungen, tagsVon, wahl, jahr, kategorieVon = () => '', kommentarVon = () => '') {
  const gewaehlt = new Set(wahl.map(klein))
  const treffer = rechnungen.filter((r) => (gewaehlt.size ? tagsVon(r).some((t) => gewaehlt.has(klein(t))) : kategorieVon(r)))
  const rang = (k) => (k === OHNE ? 1 : 0)
  const belege = treffer.filter((r) => r.status === 'sortiert' && (!jahr || r.datum.startsWith(jahr)))
    .map((r) => ({ ...r, kategorie: kategorieVon(r) || OHNE, kommentar: kommentarVon(r), hashtags: tagsVon(r).filter((t) => gewaehlt.has(klein(t))) }))
    .sort((a, b) => rang(a.kategorie) - rang(b.kategorie) || a.kategorie.localeCompare(b.kategorie, 'de') || a.datum.localeCompare(b.datum) || a.aussteller.localeCompare(b.aussteller, 'de'))
    .map((r, i) => ({ ...r, nr: i + 1 }))
  const abschnitte = [...new Set(belege.map((r) => r.kategorie))].map((name) => {
    const zeilen = belege.filter((r) => r.kategorie === name)
    return { name, zeilen, summe: cent(zeilen) }
  })
  return {
    belege, abschnitte,
    summe: cent(belege),
    ohneBetrag: belege.filter((r) => r.betrag == null).length,
    zuPruefen: treffer.filter((r) => r.status !== 'sortiert').length,
  }
}
