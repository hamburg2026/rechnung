import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findeDatum, findeAussteller, erkenne, zeilenBilden, datumAusDateiname, ausAblagePfad, ablageName, ablageOrdner } from '../src/erkennung.js'

const heute = new Date('2026-12-13')
const regeln = [
  { name: 'Telekom', suchbegriffe: ['Telekom Deutschland GmbH'] },
  { name: 'Amazon', suchbegriffe: ['Amazon EU S.a.r.l.'] },
  { name: 'Beispiel', suchbegriffe: ['Musterfirma GmbH', 'DE123456789'] },
]

test('Rechnungsdatum hinter Label, nicht Liefer- oder Fälligkeitsdatum', () => {
  const t = 'Telekom Deutschland GmbH\nLieferdatum 01.11.2026\nKundennr. Rechnungsdatum\n4711 15.11.2026\nZahlbar bis 30.11.2026'
  assert.deepEqual(findeDatum(t, heute).datum, '2026-11-15')
})

test('Datum in Worten und ISO-Format', () => {
  assert.equal(findeDatum('Rechnung vom 7. Dezember 2025', heute).datum, '2025-12-07')
  assert.equal(findeDatum('Invoice date: 2026-03-02', heute).datum, '2026-03-02')
  assert.equal(findeDatum('Rechnung vom 3. März 2026', heute).datum, '2026-03-03')
})

test('„Datum“ allein zählt, „Lieferdatum“ und „Datum der Lieferung“ nicht', () => {
  assert.equal(findeDatum('Lieferdatum 01.10.2026\nDatum: 03.10.2026', heute).datum, '2026-10-03')
  assert.equal(findeDatum('Datum der Lieferung 01.10.2026\nDatum 05.10.2026', heute).datum, '2026-10-05')
})

test('ohne Label nur bei genau einem Datum', () => {
  assert.equal(findeDatum('Irgendwas 12.06.2026 Betrag', heute).datum, '2026-06-12')
  assert.equal(findeDatum('Von 01.06.2026 bis 30.06.2026', heute).datum, null)
})

test('ungültige und zukünftige Daten werden ignoriert', () => {
  assert.equal(findeDatum('Rechnungsdatum 31.02.2026', heute).datum, null)
  assert.equal(findeDatum('Rechnungsdatum 01.01.2099', heute).datum, null)
  assert.equal(findeDatum('Rechnungsdatum 123.11.2026', heute).datum, null)
})

test('Rechnungssteller: genau eine Regel', () => {
  assert.equal(findeAussteller('TELEKOM  Deutschland\nGmbH', regeln).aussteller, 'Telekom')
  assert.equal(findeAussteller('USt-IdNr. DE 123456789', regeln).aussteller, 'Beispiel')
  assert.equal(findeAussteller('Telekom Deutschland GmbH und Musterfirma GmbH', regeln).aussteller, null)
  assert.equal(findeAussteller('Unbekannte AG', regeln).aussteller, null)
})

test('erkenne: E-Rechnung hat Vorrang und wird auf Kurznamen abgebildet', () => {
  const r = erkenne({ text: 'ohne Datum', eDatum: '2026-06-12', eAussteller: 'Musterfirma GmbH' }, regeln, heute)
  assert.deepEqual([r.datum, r.aussteller, r.status], ['2026-06-12', 'Beispiel', 'sortiert'])
  assert.equal(erkenne({ text: 'Telekom Deutschland GmbH' }, regeln, heute).status, 'pruefen')
})

test('Zeilen aus pdf.js-Stücken: Label und Wert in einer Zeile, Wortteile zusammen', () => {
  const t = zeilenBilden([
    { x: 300, y: 700, w: 60, h: 10, s: '15.11.2026' },
    { x: 50, y: 700.5, w: 40, h: 10, s: 'Rechn' },
    { x: 90, y: 700.5, w: 50, h: 10, s: 'ungsdatum' },
    { x: 50, y: 750, w: 120, h: 14, s: 'Telekom Deutschland GmbH' },
  ])
  assert.equal(t, 'Telekom Deutschland GmbH\nRechnungsdatum  15.11.2026')
})

test('Dateinamen und Mac-Ablage', () => {
  assert.equal(datumAusDateiname('20210924_Apple.pdf'), '2021-09-24')
  assert.equal(datumAusDateiname('2021-09-24 Stadtwerke.pdf'), '2021-09-24')
  assert.equal(datumAusDateiname('202109_iphone13.pdf'), null)
  assert.deepEqual(ausAblagePfad('2021/Apple/Scan.pdf'), { datei: 'Scan.pdf', datum: null, aussteller: 'Apple', jahr: '2021', sonder: null })
  assert.equal(ausAblagePfad('2025/2025-03-01_Apple.pdf').aussteller, null)
  assert.equal(ausAblagePfad('_Prüfen/x.pdf').sonder, '_Prüfen')
  const r = { datum: '2026-11-15', aussteller: 'Tele/kom' }
  assert.equal(ablageName(r), '2026-11-15_Tele kom.pdf')
  assert.equal(ablageOrdner(r), 'Tele kom')
})

import { findeBetrag } from '../src/erkennung.js'

test('Gesamtbetrag hinter eindeutigem Label', () => {
  const t = 'Telekom\nRechnungsdatum 15.11.2026\nNettobetrag 33,57 €\nUSt 19,00 % 6,38 €\nRechnungsbetrag 39,95 €\nZahlbar bis 30.11.2026'
  assert.equal(findeBetrag(t).betrag, 39.95)
})

test('Tausenderpunkt, Label in eigener Zeile, Betrag nicht mit Datum verwechseln', () => {
  assert.equal(findeBetrag('Gesamtbetrag\nEUR 1.234,56').betrag, 1234.56)
  assert.equal(findeBetrag('Gesamtbetrag fällig am 15.11.2026 : 12,50 EUR').betrag, 12.5)
})

test('Summe netto/brutto: größter Betrag gewinnt; englisches Format', () => {
  assert.equal(findeBetrag('Summe netto 33,57\nSumme brutto 39,95').betrag, 39.95)
  assert.equal(findeBetrag('Invoice total: $1,299.00').betrag, 1299)
})

test('allgemeines Label nur, wenn kein eindeutiges da ist; nichts gefunden → null', () => {
  assert.equal(findeBetrag('Betrag: 7,00 €\nGesamtbetrag 9,00 €').betrag, 9)
  assert.equal(findeBetrag('Vielen Dank für Ihren Einkauf').betrag, null)
  assert.equal(findeBetrag('Steuersatz Summe 19,00 %').betrag, null)
})

import { suchbegriffeVorschlagen, autoRegelId } from '../src/erkennung.js'

test('Suchbegriffe aus manueller Zuordnung ableiten', () => {
  const t1 = 'Hausverwaltung Schulz GmbH\nUSt-IdNr. DE 811234567\nIhre IBAN DE02120300000000202051\nBetrag 300,00 EUR bitte überweisen'
  const t2 = 'Hausverwaltung Schulz GmbH\nUSt-IdNr. DE811234567\nNebenkostenabrechnung 2026 und weiterer Text'
  assert.deepEqual(suchbegriffeVorschlagen('Hausverwaltung Schulz', [t1, t2]), ['Hausverwaltung Schulz', 'DE811234567'])
  assert.deepEqual(suchbegriffeVorschlagen('Schulz HV', [t1]), ['DE811234567'])
  assert.deepEqual(suchbegriffeVorschlagen('ABC', ['']), [])
  assert.equal(autoRegelId('Stadtwerke  Bonn'), autoRegelId('stadtwerke bonn'))
})
