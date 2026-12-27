// Inventarliste als Word-Datei (.docx) für die steuerrelevanten Belege – ohne zusätzliche Bibliothek,
// eine .docx ist ein ZIP mit XML-Dateien.
import { zipSync, strToU8 } from 'fflate'
import { ablageName } from './erkennung.js'
import { referenz } from './steuer.js'

const euro = (v) => v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
const datum = (iso) => iso.split('-').reverse().join('.')
const xml = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const belegName = (r) => `${referenz(r)}_${ablageName(r)}`

// Beschreibung = erfasste Einzelpositionen; der Kommentar steht in einer eigenen Detailzeile darunter
export function beschreibungVon(r) {
  return (r.positionen || []).map((p) => (p.menge && p.menge !== 1 ? `${String(p.menge).replace('.', ',')} × ` : '') + p.text)
}

const lauf = (text, fett) => `<w:r>${fett ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`
const absatz = (text, { stil, fett, rechts } = {}) =>
  `<w:p><w:pPr>${stil ? `<w:pStyle w:val="${stil}"/>` : ''}${rechts ? '<w:jc w:val="right"/>' : ''}</w:pPr>${lauf(text, fett)}</w:p>`

// Spaltenbreiten in Twips, zusammen die Textbreite von A4 quer
const BREITEN = [1300, 1150, 2200, 4850, 1400, 3660]
// Absatz mit anklickbarer Referenz (Verweis auf die PDF im selben Ordner)
const verweis = (text, rid) => `<w:p><w:pPr><w:pStyle w:val="Zelle"/></w:pPr><w:hyperlink r:id="${rid}"><w:r><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr><w:t>${xml(text)}</w:t></w:r></w:hyperlink></w:p>`
const zelle = (zeilen, i, opt = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${BREITEN[i]}" w:type="dxa"/>${opt.grau ? '<w:shd w:val="clear" w:color="auto" w:fill="E9EBEE"/>' : ''}</w:tcPr>${(zeilen.length ? zeilen : ['']).map((z) => (z.rid ? verweis(z.text, z.rid) : absatz(z, { stil: 'Zelle', fett: opt.fett, rechts: i === 4 }))).join('')}</w:tc>`
const zeile = (zellen, opt = {}) =>
  `<w:tr><w:trPr><w:cantSplit/>${opt.kopf ? '<w:tblHeader/>' : ''}</w:trPr>${zellen.map((z, i) => zelle(z, i, opt)).join('')}</w:tr>`

// Zeile über die ganze Tabellenbreite (Kategorie bzw. Kommentar)
const breit = (text, { fett, grau } = {}) =>
  `<w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="${BREITEN.reduce((a, b) => a + b)}" w:type="dxa"/><w:gridSpan w:val="${BREITEN.length}"/>${grau ? '<w:shd w:val="clear" w:color="auto" w:fill="F4F5F6"/>' : ''}</w:tcPr>${String(text).split('\n').map((z) => absatz(z, { stil: 'Zelle', fett })).join('')}</w:tc></w:tr>`

export function inventarDocx(belege, { jahr, hashtags, fehlend = new Set(), stand = new Date() }) {
  const summe = belege.reduce((s, r) => s + Math.round((r.betrag || 0) * 100), 0) / 100
  const ohne = belege.filter((r) => r.betrag == null).length
  const rand = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((k) => `<w:${k} w:val="single" w:sz="4" w:color="8D939C"/>`).join('')
  const tabelle = `<w:tbl><w:tblPr><w:tblW w:w="${BREITEN.reduce((a, b) => a + b)}" w:type="dxa"/><w:tblBorders>${rand}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${BREITEN.map((b) => `<w:gridCol w:w="${b}"/>`).join('')}</w:tblGrid>`
    + zeile([['Referenz'], ['Datum'], ['Rechnungssteller'], ['Beschreibung'], ['Betrag'], ['Datei / Hashtags']], { kopf: true, fett: true, grau: true })
    + belege.map((r, i) => (r.kategorie !== belege[i - 1]?.kategorie ? breit(r.kategorie, { fett: true, grau: true }) : '') + zeile([[fehlend.has(r.id) ? referenz(r) : { text: referenz(r), rid: `rId${i + 2}` }], [datum(r.datum), ...(r.seiten ? [`${r.seiten} ${r.seiten === 1 ? 'Seite' : 'Seiten'}`] : [])], [r.aussteller], beschreibungVon(r), [r.betrag == null ? 'fehlt' : euro(r.betrag)],
      [fehlend.has(r.id) ? 'PDF fehlt auf diesem Gerät' : belegName(r), r.hashtags.map((t) => `#${t}`).join(' ')]])
      + (r.kommentar ? breit(`Kommentar: ${r.kommentar}`) : '')
      + (r.kategorie !== belege[i + 1]?.kategorie ? zeile([[], [], [], [`Summe ${r.kategorie}`], [euro(belege.filter((x) => x.kategorie === r.kategorie).reduce((s, x) => s + Math.round((x.betrag || 0) * 100), 0) / 100)], []], { fett: true }) : '')).join('')
    + zeile([[], [], [], ['Gesamt'], [euro(summe)], []], { fett: true, grau: true })
    + '</w:tbl>'
  const body = absatz(`Inventarliste steuerrelevanter Belege ${jahr || '(alle Jahre)'}`, { stil: 'Titel' })
    + absatz(`${hashtags.length ? `Hashtags: ${hashtags.map((t) => `#${t}`).join(', ')}` : 'Alle Belege mit Steuerkategorie'} · ${belege.length} Belege · Stand ${stand.toLocaleDateString('de-DE')} · Jahr nach Rechnungsdatum`)
    + tabelle
    + (ohne ? absatz(`Bei ${ohne} Beleg(en) fehlt der Betrag; die Gesamtsumme ist entsprechend unvollständig.`) : '<w:p/>')
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
  const links = belege.map((r, i) => (fehlend.has(r.id) ? '' : `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="Belege/${xml(encodeURIComponent(belegName(r)))}" TargetMode="External"/>`)).join('')
  const kopf = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  const stil = (id, name, groesse, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:pPr><w:spacing w:before="0" w:after="${id === 'Zelle' ? 0 : 120}"/></w:pPr><w:rPr>${extra}<w:sz w:val="${groesse}"/></w:rPr></w:style>`
  const dateien = {
    '[Content_Types].xml': `${kopf}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    '_rels/.rels': `${kopf}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${kopf}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${links}</Relationships>`,
    'word/styles.xml': `${kopf}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="20"/><w:lang w:val="de-DE"/></w:rPr></w:rPrDefault></w:docDefaults>${stil('Standard', 'Normal', 20)}${stil('Titel', 'Title', 28, '<w:b/>')}${stil('Zelle', 'Zelle', 17)}</w:styles>`,
    'word/document.xml': `${kopf}<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  }
  return zipSync(Object.fromEntries(Object.entries(dateien).map(([k, v]) => [k, strToU8(v)])))
}
