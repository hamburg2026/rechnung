import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeData, stampChanges } from '../src/sync.js'

test('Zusammenführen: neue Rechnungen beider Geräte bleiben, neuere Änderung gewinnt, Gelöschtes kommt nicht zurück', () => {
  const local = {
    rechnungen: [{ id: 'a', aussteller: 'Alt', updatedAt: 1 }, { id: 'b', updatedAt: 1 }, { id: 'c', updatedAt: 5 }],
    regeln: [], tombstones: [{ coll: 'rechnungen', id: 'x', at: 9 }],
  }
  const remote = {
    rechnungen: [{ id: 'a', aussteller: 'Neu', updatedAt: 3 }, { id: 'x', updatedAt: 2 }, { id: 'd', updatedAt: 4 }],
    regeln: [{ id: 'r1', name: 'Telekom', suchbegriffe: ['T'], updatedAt: 1 }], tombstones: [],
  }
  const { data, stats } = mergeData(local, remote)
  const ids = data.rechnungen.map((r) => r.id).sort()
  assert.deepEqual(ids, ['a', 'b', 'c', 'd'])
  assert.equal(data.rechnungen.find((r) => r.id === 'a').aussteller, 'Neu')
  assert.equal(data.regeln.length, 1)
  assert.equal(stats.incomingTotal, 3) // a geändert, d neu, Regel neu
})

test('Änderungsstempel', () => {
  const { stamped, removed } = stampChanges([{ id: 'a', v: 1, updatedAt: 1 }, { id: 'b', updatedAt: 1 }], [{ id: 'a', v: 2, updatedAt: 1 }], 50)
  assert.equal(stamped[0].updatedAt, 50)
  assert.deepEqual(removed, ['b'])
})
