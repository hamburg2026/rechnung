import test from 'node:test'
import assert from 'node:assert/strict'
import { bereich, imZeitraum, zeitraumMonate, zeitraumName } from '../src/zeitraum.js'

const heute = new Date(2026, 11, 27)

test('Zeiträume: Jahr, rollierend, eigener Bereich', () => {
  assert.equal(zeitraumMonate('2026').length, 12)
  assert.equal(zeitraumMonate('24m', heute)[0], '2025-01')
  assert.equal(zeitraumMonate('2020:2026').length, 84)
  assert.ok(imZeitraum('2020-01-01', '2020:2026'))
  assert.ok(imZeitraum('2026-12-31', '2026:2020'))
  assert.ok(!imZeitraum('2019-12-31', '2020:2026'))
  assert.ok(!imZeitraum(null, '2026'))
  assert.ok(imZeitraum(null, ''))
  assert.deepEqual(bereich('2026:2020'), ['2020', '2026'])
  assert.equal(zeitraumName('2020:2026'), '2020–2026')
})
