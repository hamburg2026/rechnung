import test from 'node:test'
import assert from 'node:assert/strict'
import { aenderung } from '../src/massen.js'

test('Massenänderung: nur echte Änderungen, leer entfernt', () => {
  const ctx = { tags: ['Haus'], zerlege: (liste) => ({ tags: liste, tagsAus: [] }) }
  assert.deepEqual(aenderung({}, { art: 'kategorie', wert: 'Spende' }, ctx), { steuerkategorie: 'Spende' })
  assert.equal(aenderung({ steuerkategorie: 'Spende' }, { art: 'kategorie', wert: 'Spende' }, ctx), null)
  assert.deepEqual(aenderung({}, { art: 'kategorie', wert: '' }, { ...ctx, regel: { steuerkategorie: 'Spende' } }), { steuerkategorie: '' })
  assert.deepEqual(aenderung({ beschreibung: 'x' }, { art: 'kommentar', wert: '' }, ctx), { beschreibung: undefined })
  assert.equal(aenderung({}, { art: 'tagDazu', wert: '#haus' }, ctx), null)
  assert.deepEqual(aenderung({}, { art: 'tagDazu', wert: 'Praxis' }, ctx).tags, ['Haus', 'Praxis'])
  assert.deepEqual(aenderung({}, { art: 'tagWeg', wert: 'haus' }, ctx).tags, [])
})
