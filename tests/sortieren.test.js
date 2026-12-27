import test from 'node:test'
import assert from 'node:assert/strict'
import { sortiere, naechste } from '../src/sortieren.js'

test('Sortieren: Zahlen und Texte, leere Werte am Ende', () => {
  const l = [{ b: 10, t: 'b' }, { b: null, t: '' }, { b: 2, t: 'Ä' }]
  assert.deepEqual(sortiere(l, (x) => x.b).map((x) => x.b), [2, 10, null])
  assert.deepEqual(sortiere(l, (x) => x.b, false).map((x) => x.b), [10, 2, null])
  assert.deepEqual(sortiere(l, (x) => x.t).map((x) => x.t), ['Ä', 'b', ''])
  assert.equal(naechste({ spalte: 'a', auf: true }, 'a').auf, false)
  assert.equal(naechste({ spalte: 'a', auf: false }, 'b').auf, true)
})
