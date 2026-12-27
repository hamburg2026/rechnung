// Massenänderung: was sich an einer Rechnung ändert (null = nichts)
// ctx: regel = Rechnungssteller der Rechnung, tags = wirksame Hashtags, zerlege = tagsZerlegen
export function aenderung(r, { art, wert }, { regel, tags, zerlege }) {
  const v = String(wert || '').trim()
  if (art === 'kategorie' || art === 'kommentar') {
    const feld = art === 'kategorie' ? 'steuerkategorie' : 'beschreibung'
    const vorgabe = (art === 'kategorie' ? regel?.steuerkategorie : regel?.kommentar) || ''
    if ((r[feld] ?? vorgabe) === v) return null
    // bewusst leer muss gespeichert bleiben, wenn der Rechnungssteller sonst etwas vorgibt
    return { [feld]: v || (vorgabe ? '' : undefined) }
  }
  const t = v.replace(/^#+/, '')
  if (!t) return null
  const hat = tags.some((x) => x.toLowerCase() === t.toLowerCase())
  if (art === 'tagDazu' ? hat : !hat) return null
  const neu = art === 'tagDazu' ? [...tags, t] : tags.filter((x) => x.toLowerCase() !== t.toLowerCase())
  return zerlege(neu, regel?.tags || [])
}
