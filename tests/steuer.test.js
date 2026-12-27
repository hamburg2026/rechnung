import test from 'node:test'
import assert from 'node:assert/strict'
import { steuerAufstellung, referenz, imBereich } from '../src/steuer.js'
import { vorgaben, kategorieMit } from '../src/vorgaben.js'
import { encryptJSON, decryptJSON } from '../src/crypto.js'

const r = (id, datum, betrag, tags, status = 'sortiert') => ({ id, datum, betrag, tags, status, aussteller: id })

test('Steueraufstellung: nach Kategorie gruppiert, jeder Beleg einmal', () => {
  const a = steuerAufstellung([
    r('a', '2026-03-01', 0.1, ['Haus']), r('b', '2026-01-01', 0.2, ['haus']),
    r('c', '2025-01-01', 9, ['Haus']), r('d', '2026-02-01', null, ['Haus']),
    r('e', '2026-02-01', 5, ['Haus'], 'pruefen'), r('f', '2026-02-01', 5, ['privat']),
  ], (x) => x.tags, ['Haus'], '2026', (x) => ({ a: 'Spende', d: 'Handwerker' })[x.id] || '', (x) => (x.id === 'a' ? 'Kommentar' : ''))
  assert.deepEqual(a.belege.map((x) => [x.id, x.nr, x.kategorie]), [['d', 1, 'Handwerker'], ['a', 2, 'Spende'], ['b', 3, 'Ohne Steuerkategorie']])
  assert.deepEqual(a.abschnitte.map((s) => s.summe), [0, 0.1, 0.2])
  assert.equal(a.summe, 0.3)
  assert.equal(a.belege[1].kommentar, 'Kommentar')
  const ohne = steuerAufstellung([r('a', '2026-01-01', 1, []), r('b', '2026-01-01', 1, ['Haus'])], (x) => x.tags, [], '2026', (x) => (x.id === 'a' ? 'Spende' : ''))
  assert.deepEqual(ohne.belege.map((x) => x.id), ['a'])
  assert.deepEqual([a.ohneBetrag, a.zuPruefen], [1, 1])
})

test('Steuerberater: feste Referenzen und Auswahl von–bis', () => {
  const a = steuerAufstellung([r('a', '2026-01-01', 1, []), r('b', '2026-02-01', 2, []), { ...r('c', '2026-03-01', 3, []), stbDatum: '2026-04-01', stbReferenz: 'B2026-001' }],
    (x) => x.tags, [], '2026', () => 'Spende')
  assert.deepEqual(a.belege.map(referenz), ['B2026-002', 'B2026-003', 'B2026-001'])
  const ids = (o) => imBereich(a.belege, o).map((x) => x.id)
  assert.deepEqual(ids({ von: '2026-02-01', bis: '2026-03-01', basis: 'datum' }), ['b', 'c'])
  assert.deepEqual(ids({ von: '', bis: '', basis: 'datum', nurNeue: true }), ['a', 'b'])
})

test('Vorgaben: Mehrheit der früheren Belege, Rechnungssteller geht vor', () => {
  const alt = (id, extra) => ({ id, status: 'sortiert', aussteller: 'Maler', ...extra })
  const liste = [alt('1', { tags: ['Haus'], steuerkategorie: 'Handwerker' }), alt('2', { tags: ['Haus'], steuerkategorie: 'Handwerker' }), alt('3', {})]
  const tagsVon = (x) => x.tags || []
  const neu = alt('4', {})
  assert.deepEqual(vorgaben(neu, liste, undefined, tagsVon), { tags: ['Haus'], steuerkategorie: 'Handwerker' })
  assert.deepEqual(vorgaben(neu, liste, { steuerkategorie: 'Spende' }, tagsVon), { tags: ['Haus'] })
  assert.deepEqual(vorgaben(neu, [...liste, alt('5', {})], undefined, tagsVon), {})
  assert.equal(kategorieMit({ steuerkategorie: '' }, { steuerkategorie: 'Spende' }), '')
  assert.equal(kategorieMit({}, { steuerkategorie: 'Spende' }), 'Spende')
})

test('Verschlüsselung komprimiert und liest auch alte Dateien', async () => {
  const daten = { text: 'Rechnung '.repeat(1000) }
  const neu = await encryptJSON(daten, 'geheim1')
  assert.equal(neu.compression, 'gzip')
  assert.ok(neu.payload.length < 1000)
  assert.deepEqual(await decryptJSON(neu, 'geheim1'), daten)

  // Format der bisherigen Version: ohne Komprimierung
  const original = globalThis.CompressionStream
  globalThis.CompressionStream = undefined
  try {
    const alt = await encryptJSON(daten, 'geheim1')
    assert.equal(alt.compression, undefined)
    assert.deepEqual(await decryptJSON(alt, 'geheim1'), daten)
  } finally { globalThis.CompressionStream = original }
})

test('Verschlüsselung: große Daten in mehreren Stücken', async () => {
  const gross = { x: Array.from({ length: 200000 }, (_, i) => `Zeile ${i} ${Math.sin(i)}`) }
  const w = await encryptJSON(gross, 'geheim12')
  assert.equal(w.compression, 'gzip')
  assert.deepEqual(await decryptJSON(w, 'geheim12'), gross)
})
