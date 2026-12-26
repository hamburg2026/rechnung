import test from 'node:test'
import assert from 'node:assert/strict'
import { steuerAufstellung } from '../src/steuer.js'
import { encryptJSON, decryptJSON } from '../src/crypto.js'

const r = (id, datum, betrag, tags, status = 'sortiert') => ({ id, datum, betrag, tags, status, aussteller: id })

test('Steueraufstellung: Jahr, Abschnitte, Gesamt ohne Doppelzählung', () => {
  const a = steuerAufstellung([
    r('a', '2026-03-01', 0.1, ['Haus', 'Spende']), r('b', '2026-01-01', 0.2, ['haus']),
    r('c', '2025-01-01', 9, ['Haus']), r('d', '2026-02-01', null, ['Spende']),
    r('e', '2026-02-01', 5, ['Haus'], 'pruefen'), r('f', '2026-02-01', 5, ['privat']),
  ], (x) => x.tags, ['Haus', 'Spende'], '2026')
  assert.deepEqual(a.belege.map((x) => [x.id, x.nr]), [['b', 1], ['d', 2], ['a', 3]])
  assert.deepEqual(a.abschnitte.map((s) => s.summe), [0.3, 0.1])
  assert.equal(a.summe, 0.3)
  assert.deepEqual([a.ohneBetrag, a.zuPruefen, a.mehrfach], [1, 1, 1])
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
