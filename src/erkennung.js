// Feste Regeln zum Erkennen von Rechnungsdatum und Rechnungssteller.
// Kein KI-Modell: gleicher Text + gleiche Regeln → gleiches Ergebnis.
// Bewusst ohne Lookbehind-Regex, damit auch ältere iPhones/iPads die App laden.

export const MONATE = {
  januar: 1, jan: 1, jänner: 1, februar: 2, feb: 2, märz: 3, maerz: 3, mär: 3, mrz: 3,
  april: 4, apr: 4, mai: 5, juni: 6, jun: 6, juli: 7, jul: 7, august: 8, aug: 8,
  september: 9, sep: 9, sept: 9, oktober: 10, okt: 10, november: 11, nov: 11, dezember: 12, dez: 12,
  january: 1, february: 2, march: 3, may: 5, june: 6, july: 7, october: 10, oct: 10, december: 12, dec: 12,
}
const MON = Object.keys(MONATE).sort((a, b) => b.length - a.length).join('|')

const DATUM_MUSTER = [
  { re: /(\d{1,2})\s?\.\s?(\d{1,2})\s?\.\s?(\d{4}|\d{2})/g, teile: (m) => [m[3], m[2], m[1]] }, // 15.11.2026
  { re: /(\d{4})-(\d{2})-(\d{2})/g, teile: (m) => [m[1], m[2], m[3]] },                          // 2026-11-15
  { re: /(\d{1,2})\/(\d{1,2})\/(\d{4})/g, teile: (m) => [m[3], m[2], m[1]] },                   // 15/11/2026
  { re: new RegExp(`(\\d{1,2})\\.?\\s+(${MON})\\.?\\s+(\\d{4})`, 'giu'),                          // 15. November 2026
    teile: (m) => [m[3], MONATE[m[2].toLowerCase().replace(/\.$/, '')], m[1]] },
]

// Reihenfolge = Priorität. Liefer-, Leistungs- und Fälligkeitsdaten zählen bewusst nicht.
const DATUM_LABELS = [
  /Rechnungs[-\s]?datum/gi,
  /Datum\s+der\s+Rechnung/gi,
  /Rechnung\s+vom/gi,
  /Beleg[-\s]?datum/gi,
  /Ausstellungs[-\s]?datum/gi,
  /Invoice\s+date/gi,
  /Date\s+of\s+issue/gi,
  { re: /Datum(?!\s*der\s+(Lieferung|Leistung))/gi, alleinstehend: true },
]

const istZiffer = (c) => c >= '0' && c <= '9'
const WORTZEICHEN = /[\p{L}\p{N}_-]/u

function gueltigesDatum(j, m, t, heute = new Date()) {
  j = Number(j); m = Number(m); t = Number(t)
  if (j < 100) j += 2000
  if (!(m >= 1 && m <= 12 && t >= 1 && t <= 31)) return null
  const d = new Date(Date.UTC(j, m - 1, t))
  if (d.getUTCMonth() !== m - 1) return null // 31.02. usw.
  if (j < 2000 || j > heute.getFullYear() + 1) return null
  return `${j}-${String(m).padStart(2, '0')}-${String(t).padStart(2, '0')}`
}

function datumsTreffer(text, heute) {
  const out = []
  for (const { re, teile } of DATUM_MUSTER) {
    re.lastIndex = 0
    let m
    while ((m = re.exec(text))) {
      const vor = text[m.index - 1], nach = text[m.index + m[0].length]
      if ((vor && istZiffer(vor)) || (nach && istZiffer(nach) && re !== DATUM_MUSTER[3].re)) continue
      const [j, mo, t] = teile(m)
      const d = gueltigesDatum(j, mo, t, heute)
      if (d) out.push({ pos: m.index, datum: d })
    }
  }
  return out.sort((a, b) => a.pos - b.pos)
}

export const erstesDatum = (text, heute) => datumsTreffer(text, heute)[0]?.datum || null

export function findeDatum(text, heute = new Date()) {
  for (const label of DATUM_LABELS) {
    const re = label.re || label
    re.lastIndex = 0
    let m
    while ((m = re.exec(text))) {
      if (label.alleinstehend) {
        const vor = text[m.index - 1]
        if (vor && WORTZEICHEN.test(vor)) continue
      }
      const ende = m.index + m[0].length
      const fenster = text.slice(ende, ende + 120).split('\n').slice(0, 2).join('\n')
      const d = erstesDatum(fenster, heute)
      if (d) return { datum: d, hinweis: `Label „${m[0].trim()}“` }
    }
  }
  const alle = new Set(datumsTreffer(text, heute).map((t) => t.datum))
  if (alle.size === 1) return { datum: [...alle][0], hinweis: 'einziges Datum im Dokument' }
  return { datum: null, hinweis: `kein Rechnungsdatum gefunden (${alle.size} Daten im Text)` }
}

export const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()

export function findeAussteller(text, regeln) {
  const t = norm(text), tOhne = t.replace(/ /g, '')
  const treffer = []
  for (const r of regeln) {
    if (r.suchbegriffe.some((b) => { const n = norm(b); return n && (t.includes(n) || tOhne.includes(n.replace(/ /g, ''))) })) {
      treffer.push(r.name)
    }
  }
  if (treffer.length === 1) return { aussteller: treffer[0], hinweis: 'Regel' }
  if (treffer.length > 1) return { aussteller: null, hinweis: `mehrere Regeln passen: ${treffer.join(', ')}` }
  return { aussteller: null, hinweis: 'kein bekannter Rechnungssteller – unter „Rechnungssteller“ eine Regel anlegen' }
}

// Suchbegriffe für einen von Hand vergebenen Rechnungssteller aus dem Text seiner Rechnungen ableiten:
// der Name selbst, wenn er im Text steht, und USt-IdNr., die auf mindestens der Hälfte der Rechnungen stehen.
// Keine IBAN – auf Lastschrift-Rechnungen steht dort oft die eigene.
export function suchbegriffeVorschlagen(name, texte) {
  const mitText = texte.filter((t) => t && t.replace(/\s/g, '').length >= 40)
  const out = []
  const n = norm(name)
  if (n.length >= 4 && mitText.some((t) => norm(t).includes(n))) out.push(String(name).trim())
  const zaehler = new Map()
  for (const t of mitText) for (const u of new Set((t.match(/\bDE ?\d{9}\b/g) || []).map((x) => x.replace(' ', '')))) zaehler.set(u, (zaehler.get(u) || 0) + 1)
  for (const [u, k] of zaehler) if (k >= Math.ceil(mitText.length / 2)) out.push(u)
  return out
}
export const autoRegelId = (name) => `auto-${norm(name).replace(/[^\p{L}\p{N}]+/gu, '-')}`

// Verkäufername aus einer E-Rechnung auf den Kurznamen einer Regel abbilden
export function ausstellerAusName(name, regeln) {
  const n = norm(name)
  for (const r of regeln) if (r.suchbegriffe.some((b) => { const x = norm(b); return x && (n.includes(x) || x.includes(n)) })) return r.name
  return String(name).trim()
}

// Gesamtentscheidung aus Text und ggf. E-Rechnungs-Daten
// --- Rechnungsbetrag ----------------------------------------------------------
// Ebene 1: eindeutige Summen-Bezeichnungen, Ebene 2: allgemeine. Innerhalb einer Ebene
// zählt der größte Betrag (z. B. „Summe netto 33,57 / Summe brutto 39,95“ → 39,95).
const BETRAG_LABELS = [
  /Gesamt[-\s]?betrag|Rechnungs[-\s]?betrag|End[-\s]?betrag|Gesamt[-\s]?summe|Rechnungs[-\s]?summe|zu\s+zahlen(?:der\s+Betrag)?|Zahl[-\s]?betrag|Brutto[-\s]?betrag|Gesamt\s+brutto|Summe\s+brutto|Grand\s+total|Amount\s+due|Total\s+due|Invoice\s+total/gi,
  /Summe|Gesamt|Betrag|Total|Brutto/gi,
]
const ZAHL_DE = /(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})/g
const ZAHL_EN = /(\d{1,3}(?:,\d{3})+\.\d{2}|\d+\.\d{2})/g

function betraegeIn(fenster) {
  const out = []
  for (const [re, de] of [[ZAHL_DE, true], [ZAHL_EN, false]]) {
    re.lastIndex = 0
    let m
    while ((m = re.exec(fenster))) {
      const vor = fenster[m.index - 1], nach = fenster.slice(m.index + m[0].length)
      if (vor && /[\d.,]/.test(vor)) continue                // Teil einer größeren Zahl
      if (/^\d|^[.,]\d/.test(nach)) continue                  // z. B. Datum 15.11.2026
      if (/^\s*%/.test(nach)) continue                        // Steuersatz
      const wert = de ? Number(m[1].replace(/\./g, '').replace(',', '.')) : Number(m[1].replace(/,/g, ''))
      if (Number.isFinite(wert) && wert > 0 && wert < 10_000_000) out.push(wert)
    }
    if (out.length) break                                    // deutsches Format hat Vorrang
  }
  return out
}

export function findeBetrag(text) {
  for (const re of BETRAG_LABELS) {
    re.lastIndex = 0
    const kandidaten = []
    let m
    while ((m = re.exec(text))) {
      const ende = m.index + m[0].length
      const fenster = text.slice(ende, ende + 140).split('\n').slice(0, 2).join('\n')
      const b = betraegeIn(fenster)
      if (b.length) kandidaten.push(b[0])
    }
    if (kandidaten.length) return { betrag: Math.round(Math.max(...kandidaten) * 100) / 100, hinweis: 'Betrag aus Text' }
  }
  return { betrag: null, hinweis: 'kein Gesamtbetrag gefunden' }
}

export const betragAusXml = (t) => { const n = Number(String(t || '').trim()); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null }

// --- Einzelpositionen (z. B. Kassenbon) ----------------------------------------
// Feste Regeln: Zeile = Bezeichnung + Preis am Zeilenende (ggf. mit Steuerkennzeichen A/B),
// Mengenzeilen wie „2 x 0,99“ oder „0,456 kg x 1,99 EUR/kg“ gehören zur benachbarten Position,
// Schluss bei „Summe“, „Zu zahlen“, „Gesamt“ … Adresse, Datum, Steuer- und Zahlungszeilen werden übergangen.
const POS_STOPP = /^(zwischen)?summe\b|^gesamt|^zu\s+zahlen|^total\b|^endbetrag|^rechnungsbetrag|^bar\b|^ec[-\s]|^karte\b|^kartenzahlung|^girocard|^visa\b|^mastercard|^gegeben|^r(ü|ue)ckgeld|^mwst|^ust\b|^steuer|^netto\b|^brutto\b|^posten\b|^anzahl\s+artikel/i
const POS_AUSLASSEN = /datum|uhrzeit|\bbon\b|\bkasse\b|beleg|steuer-?nr|ust-?id|\bust\.|\btel\.?\b|telefon|www\.|@|\biban\b|\bbic\b|filiale|markt\s?nr|vielen\s+dank|\d{1,2}[.:]\d{2}[.:]\d{2,4}|\d{1,2}:\d{2}/i
const POS_ZEILE = /^(.*?\p{L}.*?)\s+(-?\d{1,4}[.,]\d{2})(?:\s*(?:€|EUR))?(?:\s+(?:[A-D]{1,2}|\*|[12]))?\s*$/u
const POS_MENGE = /^(\d+(?:[.,]\d+)?)\s*(?:stk\.?|st\.?|kg|g)?\s*[xX×*]\s*(\d+[.,]\d{2})(?:\s*(?:€|EUR))?(?:\s*\/\s*kg)?(?:\s+(-?\d+[.,]\d{2}))?/i
const zahl = (t) => Number(String(t).replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))

// Tabellenzeile (z. B. Metro, Großhandel):
// [+] Art.-Nr. [EAN] Bezeichnung Einheit Einzelpreis Menge Betrag Anzahl Gesamt [MwSt] [Grundpreis]
const POS_TABELLE = /^\+?\s*(?:\d{3,8}(?:\.\d)?\s+)?(?:\d{8,14}\s+)?(.*?\p{L}.*?)\s+([A-ZÄÖÜ]{1,3})\s+(\d+,\d{2,3})\s+(\d+(?:,\d+)?)\s+(-?\d+,\d{2})\s+(\d+)\s+(-?\d+,\d{2})(?:\s*[A-D])?(?:\s+(\d+,\d{2,3}))?((?:\s+[A-Z*]{1,3})*)\s*$/u
const POS_GRUPPE = /^\*{2,}\s*(.+?)\s*\*{2,}$/
// Tabellenzeile mit Positionsnummer (z. B. Onlineshop/Fanshop, Dezimalpunkt):
// Pos. Art.-Nr. Bezeichnung [Größe] Menge Preis [Rabatt %] MwSt % Netto
const POS_TABELLE_MWST = /^(\d{1,3})\s+([A-Z0-9][A-Z0-9-]{3,})\s+(.*?\p{L}.*?)\s+(\d+)\s+(\d+[.,]\d{2})\s+(?:(\d{1,2}(?:[.,]\d+)?)\s+)?(\d{1,2}[.,]\d{2})\s+(\d+[.,]\d{2})$/u
const DEZ = (t) => Number(String(t).replace(',', '.'))

// Zweizeiler (z. B. Baumarkt): Zeile 1 = EAN + Bezeichnung, Zeile 2 = Menge ST [à Einzelpreis] MwSt Betrag.
// Tolerant gegenüber typischen Lesefehlern der Texterkennung („15T“ = „1 ST“, „17,9“ statt „17,96“).
const EAN_ZEILE = /^(\d{8,14})\s+(.*\p{L}.*)$/u
const EAN_PREIS = /^[^\p{L}\d]*(\d{1,3})?\s*(?:ST|5T|8T|STK|STÜCK)\b(.*)$/iu
const EAN_BETRAG = /(-?\d{1,5}[,.]\d{1,2})\s*-?\s*$/
const EAN_EINZEL = /[aà@]\s*(\d+[,.]\d{2})\b/
const OCR_REST = /(\s+(?:\S*[^\p{L}\p{N}\s]\S*|\p{L}))+$/u
const RABATT = /rabatt|nachlass|coupon|gutschein/i

function eanPositionen(zeilen) {
  const out = []
  let name = null, nachSumme = -1
  for (let i = 0; i < zeilen.length; i++) {
    const z = zeilen[i]
    if (nachSumme >= 0) {
      // nach der Zwischensumme nur noch Rabattzeilen (Betrag mit Minus, ggf. in der Folgezeile)
      if (i - nachSumme > 6 || /^end|^gesamt|^summe|^zu\s+zahlen|^karte|^bar\b/i.test(z)) break
      if (!RABATT.test(z) || /nummer/i.test(z)) continue
      const hier = z.match(/(\d+[,.]\d{2})\s*-\s*$/), dann = zeilen[i + 1]?.match(/(\d+[,.]\d{2})\s*-\s*$/)
      const b = hier || dann
      if (b) out.push({ text: z.replace(/\s*(\d+[,.]\d{2})\s*-\s*$/, '').trim(), betrag: -DEZ(b[1]) })
      continue
    }
    if (/^(zwischen)?summe|^zwischensumme/i.test(z)) { if (out.length) nachSumme = i; continue }
    const e = z.match(EAN_ZEILE)
    if (e) { name = e[2].replace(OCR_REST, '').trim(); continue }
    const p = name && z.match(EAN_PREIS)
    if (!p) continue
    const b = p[2].match(EAN_BETRAG)
    if (!b) { name = null; continue } // Preiszeile unlesbar
    const menge = p[1] ? Number(p[1]) : 1
    const einzel = p[2].match(EAN_EINZEL) ? DEZ(p[2].match(EAN_EINZEL)[1]) : null
    let betrag = DEZ(b[1])
    if (einzel != null && Math.abs(menge * einzel - betrag) < 0.1) betrag = Math.round(menge * einzel * 100) / 100
    out.push({ text: name, betrag, menge, einzel: einzel ?? Math.round((betrag / menge) * 100) / 100 })
    name = null
  }
  return out.some((p) => p.betrag > 0) ? out : []
}

function mwstZeile(zeile) {
  const m = zeile.match(POS_TABELLE_MWST)
  if (!m) return null
  const menge = Number(m[4]), einzel = DEZ(m[5]), rabatt = m[6] ? DEZ(m[6]) : 0, mwst = DEZ(m[7]), netto = DEZ(m[8])
  if (mwst > 25 || rabatt >= 100) return null
  // bezahlter Preis = Menge × Preis − Rabatt; passt er nicht zur Netto-Spalte, gilt Netto + MwSt.
  let brutto = Math.round(menge * einzel * (1 - rabatt / 100) * 100) / 100
  if (Math.abs(brutto / (1 + mwst / 100) - netto) > 0.02 * Math.max(1, menge)) brutto = Math.round(netto * (1 + mwst / 100) * 100) / 100
  // doppelte Größenangabe am Ende entfernen („… 2025-26 M M“ → „… 2025-26 M“)
  const name = m[3].trim().replace(/\s+(\S{1,4})\s+\1$/, ' $1')
  return { text: name, betrag: brutto, menge, einzel: Math.round(einzel * (1 - rabatt / 100) * 100) / 100, ...(rabatt ? { rabatt } : {}) }
}

export function findePositionen(text) {
  const ean = eanPositionen(String(text || '').split('\n').map((z) => z.replace(/\s+/g, ' ').trim()).filter(Boolean))
  const positionen = [], tabelle = []
  let offeneMenge = null, gestoppt = false, gruppe = null
  for (const roh of String(text || '').split('\n')) {
    const zeile = roh.replace(/\s+/g, ' ').trim()
    if (!zeile) continue
    const g = zeile.match(POS_GRUPPE)
    if (g) { if (!/^(anfang|ende)\b/i.test(g[1])) gruppe = g[1]; continue }
    // Tabellenzeilen sind eindeutig aufgebaut und gelten überall auf der Rechnung
    const tm = mwstZeile(zeile)
    if (tm) { tabelle.push({ ...tm, ...(gruppe ? { gruppe } : {}) }); continue }
    const t = zeile.match(POS_TABELLE)
    if (t) {
      // Zeile immer übernehmen; maßgeblich ist der Zeilenbetrag auf der Rechnung
      // (Menge × Einzelpreis muss nicht aufgehen, z. B. bei Gewichtsware, Gebinden, Rabatten)
      const einzel = zahl(t[3]), menge = zahl(t[4]) * Number(t[6])
      let betrag = Math.round(zahl(t[7]) * 100) / 100, stueck = einzel, aktion = null
      // „*“ = Aktionspreis: letzte Spalte ist der tatsächlich bezahlte (reduzierte) Stückpreis
      if (t[8] && /\*/.test(t[9] || '') && zahl(t[8]) < einzel) {
        stueck = zahl(t[8]); aktion = einzel
        betrag = Math.round(stueck * menge * 100) / 100
      }
      tabelle.push({ text: t[1].trim(), betrag, menge, einzel: Math.round(stueck * 1000) / 1000, ...(aktion ? { regulaer: aktion } : {}), ...(gruppe ? { gruppe } : {}) })
      continue
    }
    if (gestoppt) continue
    if (POS_STOPP.test(zeile)) { if (positionen.length) gestoppt = true; continue }
    const mm = zeile.match(POS_MENGE)
    if (mm) {
      const menge = zahl(mm[1]), einzel = zahl(mm[2])
      const vorher = positionen[positionen.length - 1]
      if (vorher && vorher.menge == null && Math.abs(vorher.betrag - menge * einzel) < 0.02) { vorher.menge = menge; vorher.einzel = einzel }
      else offeneMenge = { menge, einzel }
      continue
    }
    if (POS_AUSLASSEN.test(zeile)) continue
    const m = zeile.match(POS_ZEILE)
    if (!m) continue
    const name = m[1].replace(/^\d{4,}\s+/, '').replace(/\s+[A-D]$/, '').trim()
    if (name.length < 2) continue
    const p = { text: name, betrag: Math.round(zahl(m[2]) * 100) / 100, ...(gruppe ? { gruppe } : {}) }
    if (offeneMenge && Math.abs(p.betrag - offeneMenge.menge * offeneMenge.einzel) < 0.02) { p.menge = offeneMenge.menge; p.einzel = offeneMenge.einzel }
    offeneMenge = null
    positionen.push(p)
  }
  // Gibt es Tabellenzeilen, sind die übrigen Treffer Summen- oder Hinweiszeilen
  return tabelle.length ? tabelle : ean.length ? ean : positionen
}

// Stand der Positionsregeln – steigt, wenn sich die Regeln ändern (vorhandene Rechnungen werden dann neu gelesen)
export const POS_REGELSTAND = 7

// Passt die Summe der Positionen zum Gesamtbetrag? 'ok' | 'netto' (Positionen ohne MwSt.) | 'abweichung'
export function positionsPruefung(pos, betrag) {
  const s = Math.round((pos || []).reduce((x, p) => x + (Number(p.betrag) || 0), 0) * 100) / 100
  if (betrag == null || !pos?.length) return { status: 'ok', summe: s, differenz: 0 }
  const d = Math.round((betrag - s) * 100) / 100
  // je Position ein Cent Spielraum für Rundungen (z. B. bei Rabatten)
  if (Math.abs(d) <= Math.max(0.01, 0.01 * pos.length) + 1e-9) return { status: 'ok', summe: s, differenz: d }
  if (s > 0 && betrag / s >= 1.045 && betrag / s <= 1.195) return { status: 'netto', summe: s, differenz: d }
  return { status: 'abweichung', summe: s, differenz: d }
}

export const positionsSumme = (pos) => Math.round((pos || []).reduce((s, p) => s + (Number(p.betrag) || 0), 0) * 100) / 100
export const produktSchluessel = (t) => norm(t).replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim()

export function erkenne({ text = '', eDatum = null, eAussteller = null, eBetrag = null, ePositionen = null }, regeln, heute = new Date()) {
  const hinweise = []
  let datum = eDatum, aussteller = null
  if (eDatum) hinweise.push('Datum aus E-Rechnung')
  if (eAussteller) { aussteller = ausstellerAusName(eAussteller, regeln); hinweise.push('Rechnungssteller aus E-Rechnung') }
  if (!datum) { const r = findeDatum(text, heute); datum = r.datum; hinweise.push(r.hinweis) }
  if (!aussteller) { const r = findeAussteller(text, regeln); aussteller = r.aussteller; hinweise.push(r.hinweis) }
  const betrag = eBetrag ?? findeBetrag(text).betrag
  // Einzelpositionen: aus der E-Rechnung immer, aus dem Text nur, wenn beim Rechnungssteller eingeschaltet
  const regel = aussteller ? regeln.find((r) => r.name.toLowerCase() === aussteller.toLowerCase()) : null
  const positionen = ePositionen?.length ? ePositionen : regel?.positionen ? findePositionen(text) : undefined
  return {
    datum, aussteller, status: datum && aussteller ? 'sortiert' : 'pruefen', hinweis: hinweise.join('; '),
    betrag, betragQuelle: betrag == null ? null : eBetrag != null ? 'E-Rechnung' : 'Text',
    ...(positionen ? { positionen, positionenQuelle: ePositionen?.length ? 'E-Rechnung' : 'Text', positionenStand: POS_REGELSTAND } : {}),
  }
}

// --- Textzeilen aus Positionsangaben bilden (pdf.js) ------------------------
// stuecke: { x, y (von unten), w, h, s }
export function zeilenBilden(stuecke) {
  const zeilen = []
  for (const st of [...stuecke].filter((s) => s.s && s.s.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const z = zeilen[zeilen.length - 1]
    if (z && Math.abs(z.y - st.y) < Math.max(st.h, z.h, 1) * 0.6) z.teile.push(st)
    else zeilen.push({ y: st.y, h: st.h, teile: [st] })
  }
  return zeilen.map((z) => {
    const t = z.teile.sort((a, b) => a.x - b.x)
    let out = '', ende = null
    for (const s of t) {
      if (ende !== null) {
        const luecke = s.x - ende
        if (luecke > Math.max(s.h, 4) * 1.5) out += '  '
        else if (luecke > Math.max(s.h, 4) * 0.15 && !out.endsWith(' ') && !s.s.startsWith(' ')) out += ' '
      }
      out += s.s
      ende = s.x + (s.w || 0)
    }
    return out.replace(/[ \t]+$/, '')
  }).join('\n')
}

// --- E-Rechnung (ZUGFeRD / Factur-X / XRechnung) ----------------------------
const kompaktDatum = (t) => {
  const s = String(t || '').trim()
  const m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/)
  return m ? gueltigesDatum(m[1], m[2], m[3], new Date(9999, 0, 1)) : null
}

export function eRechnungAusDokument(doc) {
  const alle = (name) => Array.from(doc.getElementsByTagNameNS('*', name))
  const root = doc.documentElement
  if (!root) return { eDatum: null, eAussteller: null, eBetrag: null, ePositionen: null }
  if (root.localName === 'CrossIndustryInvoice') {
    const dt = alle('IssueDateTime')[0]
    const ds = dt && Array.from(dt.getElementsByTagNameNS('*', 'DateTimeString'))[0]
    const seller = alle('SellerTradeParty')[0]
    const name = seller && Array.from(seller.childNodes).find((n) => n.localName === 'Name')
    const summe = alle('GrandTotalAmount')[0] || alle('DuePayableAmount')[0]
    const kind = (el, n) => el && Array.from(el.getElementsByTagNameNS('*', n))[0]
    const ePositionen = alle('IncludedSupplyChainTradeLineItem').map((li) => {
      const preis = kind(li, 'NetPriceProductTradePrice') || kind(li, 'GrossPriceProductTradePrice')
      return {
        text: kind(kind(li, 'SpecifiedTradeProduct'), 'Name')?.textContent?.trim() || 'Position',
        menge: Number(kind(li, 'BilledQuantity')?.textContent) || undefined,
        einzel: betragAusXml(kind(preis, 'ChargeAmount')?.textContent) ?? undefined,
        betrag: Number(kind(li, 'LineTotalAmount')?.textContent) || 0,
      }
    })
    return { eDatum: kompaktDatum(ds?.textContent), eAussteller: name?.textContent?.trim() || null, eBetrag: betragAusXml(summe?.textContent), ePositionen: ePositionen.length ? ePositionen : null }
  }
  const issue = Array.from(root.childNodes).find((n) => n.localName === 'IssueDate')
  const sup = alle('AccountingSupplierParty')[0]
  let name = null
  if (sup) {
    const reg = Array.from(sup.getElementsByTagNameNS('*', 'RegistrationName'))[0] || Array.from(sup.getElementsByTagNameNS('*', 'Name'))[0]
    name = reg?.textContent?.trim() || null
  }
  const summe = alle('TaxInclusiveAmount')[0] || alle('PayableAmount')[0]
  const kind = (el, n) => el && Array.from(el.getElementsByTagNameNS('*', n))[0]
  const ePositionen = alle('InvoiceLine').map((li) => ({
    text: kind(kind(li, 'Item'), 'Name')?.textContent?.trim() || 'Position',
    menge: Number(kind(li, 'InvoicedQuantity')?.textContent) || undefined,
    einzel: betragAusXml(kind(kind(li, 'Price'), 'PriceAmount')?.textContent) ?? undefined,
    betrag: Number(kind(li, 'LineExtensionAmount')?.textContent) || 0,
  }))
  return { eDatum: kompaktDatum(issue?.textContent), eAussteller: name, eBetrag: betragAusXml(summe?.textContent), ePositionen: ePositionen.length ? ePositionen : null }
}

// --- Dateinamen und Ablage --------------------------------------------------
// Datum am Dateianfang: 2026-11-15_Telekom.pdf oder 20261115_Telekom.pdf
export function datumAusDateiname(name) {
  const m = String(name).replace(/\.pdf$/i, '').match(/^(\d{4})-?(\d{2})-?(\d{2})(?:[_\- ]|$)/)
  return m ? gueltigesDatum(m[1], m[2], m[3], new Date(9999, 0, 1)) : null
}

// Aus einem Pfad innerhalb der Mac-Ablage (z. B. "2021/Apple/20210924_x.pdf", ohne den Ablageordner selbst):
// Rechnungssteller = Ordnername, Datum = Dateianfang, Jahr ersatzweise aus dem Jahresordner.
export function ausAblagePfad(pfad) {
  const teile = String(pfad).split('/').filter(Boolean)
  const datei = teile.pop() || ''
  const istJahr = (t) => /^(19|20)\d{2}$/.test(t)
  const sonder = teile.find((t) => t.startsWith('_')) || null
  const aussteller = [...teile].reverse().find((t) => !istJahr(t) && !t.startsWith('_')) || null
  const jahr = [...teile].reverse().find(istJahr) || null
  return { datei, datum: datumAusDateiname(datei), aussteller, jahr, sonder }
}

export function sicher(name) {
  return String(name || '').replace(/[\\/:*?"<>|\n\r\t]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'Unbekannt'
}

export const ablageName = (r) => `${r.datum}_${sicher(r.aussteller)}.pdf`
export const ablageOrdner = (r) => sicher(r.aussteller)
