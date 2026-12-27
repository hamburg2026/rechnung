// Steueraufstellung, gruppiert nach Kategorie: mit gewählten Hashtags zählen nur Belege mit diesen,
// ohne Auswahl alle Belege mit Steuerkategorie
export const OHNE = 'Ohne Steuerkategorie'
const klein = (s) => s.toLowerCase()
const cent = (liste) => liste.reduce((s, r) => s + Math.round((r.betrag || 0) * 100), 0) / 100

// eindeutige Referenz: steht im PDF-Namen, in der Inventarliste, im Ausdruck und in der CSV.
// Beim Vermerk „hochgeladen“ wird sie am Beleg festgehalten (stbReferenz) und bleibt dann gleich.
const nummer = (datum, nr) => `B${datum.slice(0, 4)}-${String(nr).padStart(3, '0')}`
export const referenz = (r) => r.stbReferenz || nummer(r.datum, r.nr)

// Zusammenstellung je Steuerkategorie; auch für eine Auswahl der Belege
export function zusammenfassen(belege) {
  const abschnitte = [...new Set(belege.map((r) => r.kategorie))].map((name) => {
    const zeilen = belege.filter((r) => r.kategorie === name)
    return { name, zeilen, summe: cent(zeilen) }
  })
  return { belege, abschnitte, summe: cent(belege), ohneBetrag: belege.filter((r) => r.betrag == null).length }
}

// Belege im Zeitraum von–bis (Rechnungsdatum oder Tag der Erfassung), auf Wunsch nur noch nicht hochgeladene
export function imBereich(belege, { von, bis, basis, nurNeue }) {
  const tag = (r) => (basis === 'erfasst' ? (r.hinzugefuegt ? new Date(r.hinzugefuegt).toLocaleDateString('sv-SE') : '') : r.datum)
  return belege.filter((r) => (!nurNeue || !r.stbDatum) && (!von || tag(r) >= von) && (!bis || (tag(r) !== '' && tag(r) <= bis)))
}

export function steuerAufstellung(rechnungen, tagsVon, wahl, jahr, kategorieVon = () => '', kommentarVon = () => '') {
  const gewaehlt = new Set(wahl.map(klein))
  const treffer = rechnungen.filter((r) => (gewaehlt.size ? tagsVon(r).some((t) => gewaehlt.has(klein(t))) : kategorieVon(r)))
  const rang = (k) => (k === OHNE ? 1 : 0)
  // bereits vergebene Referenzen nicht ein zweites Mal verwenden
  const belegt = new Set(rechnungen.map((r) => r.stbReferenz).filter(Boolean))
  let nr = 0
  const belege = treffer.filter((r) => r.status === 'sortiert' && (!jahr || r.datum.startsWith(jahr)))
    .map((r) => ({ ...r, kategorie: kategorieVon(r) || OHNE, kommentar: kommentarVon(r), hashtags: tagsVon(r) }))
    .sort((a, b) => rang(a.kategorie) - rang(b.kategorie) || a.kategorie.localeCompare(b.kategorie, 'de') || a.datum.localeCompare(b.datum) || a.aussteller.localeCompare(b.aussteller, 'de'))
    .map((r) => {
      if (r.stbReferenz) return r
      do nr++; while (belegt.has(nummer(r.datum, nr)))
      return { ...r, nr }
    })
  return {
    ...zusammenfassen(belege),
    zuPruefen: treffer.filter((r) => r.status !== 'sortiert').length,
  }
}
