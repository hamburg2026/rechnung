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

import { findePositionen, positionsSumme, erkenne as erkenne2 } from '../src/erkennung.js'

const REWE = `REWE Markt GmbH
Hauptstr. 12, 50667 Köln
UID Nr.: DE812706034
EUR
BIO BANANE 1,98 B
2 Stk x 0,99
VOLLMILCH 3,5% 1,19 B
LAUGENBREZEL 0,79 B
0,456 kg x 3,99 EUR/kg
GOUDA JUNG 1,82 B
PFAND 0,25 A
RABATT -0,30 B
--------------------------
SUMME EUR 5,73
Geg. EC-Cash EUR 5,73
Steuer % Netto Steuer Brutto
B= 7,0% 5,12 0,36 5,48
Datum: 15.12.2026 Uhrzeit: 14:23:11
Bon-Nr.: 4711`

test('Kassenbon: Positionen mit Mengenzeilen, Pfand, Rabatt; Schluss bei SUMME', () => {
  const p = findePositionen(REWE)
  assert.deepEqual(p.map((x) => x.text), ['BIO BANANE', 'VOLLMILCH 3,5%', 'LAUGENBREZEL', 'GOUDA JUNG', 'PFAND', 'RABATT'])
  const n = Object.fromEntries(p.map((x) => [x.text, x]))
  assert.equal(n['BIO BANANE'].betrag, 1.98); assert.equal(n['BIO BANANE'].menge, 2); assert.equal(n['BIO BANANE'].einzel, 0.99)
  assert.equal(n['GOUDA JUNG'].menge, 0.456); assert.equal(n['GOUDA JUNG'].einzel, 3.99)
  assert.equal(n.PFAND.betrag, 0.25); assert.equal(n.RABATT.betrag, -0.3)
  assert.ok(!p.some((x) => /SUMME|Steuer|Datum|Hauptstr/i.test(x.text)))
  assert.equal(positionsSumme(p), 5.73)
})

test('Mengenzeile vor der Position (Aldi-Stil)', () => {
  const p = findePositionen('ALDI SÜD\n3 x 0,49\nJOGHURT NATUR 1,47 A\nBROT 1,29 A\nSumme 2,76')
  assert.deepEqual(p, [{ text: 'JOGHURT NATUR', betrag: 1.47, menge: 3, einzel: 0.49 }, { text: 'BROT', betrag: 1.29 }])
})

test('Positionen nur bei eingeschaltetem Rechnungssteller oder aus E-Rechnung', () => {
  const regeln = [{ name: 'REWE', suchbegriffe: ['REWE Markt'], positionen: true }, { name: 'Telekom', suchbegriffe: ['Telekom'] }]
  assert.equal(erkenne2({ text: REWE }, regeln).positionen.length > 3, true)
  assert.equal(erkenne2({ text: 'Telekom\nRechnungsdatum 01.12.2026\nGrundgebühr 39,95' }, regeln).positionen, undefined)
  const e = erkenne2({ text: 'x', eDatum: '2026-01-01', eAussteller: 'Telekom', ePositionen: [{ text: 'A', betrag: 1 }] }, regeln)
  assert.equal(e.positionenQuelle, 'E-Rechnung')
})

test('Großhandels-Tabelle (Metro-Aufbau): Spalten, Leergut, Warengruppen; Summenzeilen ignoriert', () => {
  const t = `METRO Deutschland GmbH
Rechnung
**** Molkerei ****
111111.1 4000000000001 200g FRISCHKAESE NATUR  ST  1,490  2  2,98  1  2,98 B  7,450
222222.2 4000000000002 1kg KARTOFFELSALAT  EI  4,990  1  4,99  1  4,99 B  4,990
**** Getränke ****
333333.3 4000000000003 0,75 MW MINERALWASSER  FL  0,590  12  7,08  1  7,08 A  0,787
+ 444444.4  MW LEERGUT KASTEN  ST  3,420  1  3,42  1  3,42 A  3,420
**** Wein / Sekt ****
555555.5 8000000000005 0,75L ROTWEIN TROCKEN  KT  6,990  6  41,94  1  41,94 A  9,320
Warenwert netto 60,41
MwSt 19 % 11,48
Summe 71,89
Zu zahlender Betrag 71,89`
  const p = findePositionen(t)
  assert.deepEqual(p.map((x) => x.text), ['200g FRISCHKAESE NATUR', '1kg KARTOFFELSALAT', '0,75 MW MINERALWASSER', 'MW LEERGUT KASTEN', '0,75L ROTWEIN TROCKEN'])
  assert.deepEqual([p[0].menge, p[0].einzel, p[0].betrag, p[0].gruppe], [2, 1.49, 2.98, 'Molkerei'])
  assert.deepEqual([p[2].menge, p[2].betrag, p[2].gruppe], [12, 7.08, 'Getränke'])
  assert.deepEqual([p[4].menge, p[4].einzel, p[4].betrag, p[4].gruppe], [6, 6.99, 41.94, 'Wein / Sekt'])
  assert.equal(positionsSumme(p), 60.41)
})

test('Shop-Tabelle mit Positionsnummer, Rabatt und MwSt-Spalte: Nummern vorne weg, Bruttopreis', () => {
  const t = `Lieferschein / Rechnung
Pos Artikel Bezeichnung Menge Preis Rabatt MwSt Netto
1  AB1234  Schal Logo schwarz  1  20.00  19.00  16.81
2  AB2099  Aufkleber Set 1er  2  5.00  10  19.00  7.56
Pack
3  12345678 Trikot Heim 2025-26 M  M  1  59.95  19.00  50.38
4  AB4100  Flock Name und Nummer 10 MUSTER  1  15.00  19.00  12.61
Zwischensumme 101.45
Versand 4.95
Gesamt 106.40`
  const p = findePositionen(t)
  assert.deepEqual(p.map((x) => x.text), ['Schal Logo schwarz', 'Aufkleber Set 1er', 'Trikot Heim 2025-26 M', 'Flock Name und Nummer 10 MUSTER'])
  assert.deepEqual([p[1].menge, p[1].einzel, p[1].betrag, p[1].rabatt], [2, 4.5, 9, 10])
  assert.equal(p[2].betrag, 59.95)
})

test('Tabellenzeilen werden auch übernommen, wenn Menge × Einzelpreis nicht genau den Betrag ergibt', () => {
  const p = findePositionen(`**** Obst / Gemüse ****
123456.7 4000000000009 BANANEN LOSE  KG  1,990  1  3,46  1  3,46 B  1,990
234567.8 4000000000010 ZITRONEN 500g NETZ  ST  1,290  2  2,40  1  2,40 B  2,580
Summe 5,86`)
  assert.deepEqual(p.map((x) => [x.text, x.betrag]), [['BANANEN LOSE', 3.46], ['ZITRONEN 500g NETZ', 2.4]])
})

test('Tabellenzeilen mit Kennzeichen am Ende (*, W) und Warenkontrollschein-Rahmen', () => {
  const p = findePositionen(`*** ANFANG WARENKONTROLLSCHEIN *** 1/0/0001/000001 (1-000001) SelfScanningWS
**** Wein / Sekt ****
111111.1 9400000000001 0,75l WEISSWEIN TROCKEN  KT  7,790  6  46,74  1  46,74 A  7,390 *
**** Drogerie ****
222222.2 7300000000002 8x45 KUECHENROLLE  BT  4,490  1  4,49  1  4,49 A  4,490  W
**** Obst / Gemuese ****
333333.3 8400000000003 1kg PFIRSICHE ES  SH  1,990  1  1,99  1  1,99 B  1,990
KL.1
*** ENDE WARENKONTROLLSCHEIN *** Zwischensumme: 50,82`)
  assert.deepEqual(p.map((x) => [x.text, x.betrag, x.gruppe]), [
    ['0,75l WEISSWEIN TROCKEN', 44.34, 'Wein / Sekt'], ['8x45 KUECHENROLLE', 4.49, 'Drogerie'], ['1kg PFIRSICHE ES', 1.99, 'Obst / Gemuese']])
  assert.deepEqual([p[0].einzel, p[0].regulaer, p[0].menge], [7.39, 7.79, 6])
})

test('Zweizeiler mit EAN (Baumarkt), Lesefehler der Texterkennung, Rabatte nach der Zwischensumme', () => {
  const p = findePositionen(`Lieferdatum = Kassenbondatum
01234. 10 1234. 0003 19.07.2026 12:23:33
4000000000011 Rasenmäher Akku 40V
1 ST 1Bw 299,49
4000000000028 Stauden/Gräser |. S.
#3 ST a 10,99 !A 32,97
4000000000035 Blumenzwiebeln Mix
4ST a 4,49 1A 17,9
4000000000042 Olivenbaum e
18T 1B led -
4000000000059 Blumenerde 40l t
15T 1B 9,49
Zwischensumme in € 359,85
Coupon Rabatt 5,00 % 18,00-
Coupon-Nummer 1234567890
Kundenkarte Rabatt 1 %
von 341,85 = 3,42-
Endsumme 338,43
Karte *xxx1234`)
  assert.deepEqual(p.map((x) => [x.text, x.menge, x.betrag]), [
    ['Rasenmäher Akku 40V', 1, 299.49], ['Stauden/Gräser', 3, 32.97], ['Blumenzwiebeln Mix', 4, 17.96],
    ['Blumenerde 40l', 1, 9.49], ['Coupon Rabatt 5,00 %', undefined, -18], ['Kundenkarte Rabatt 1 %', undefined, -3.42]])
})
