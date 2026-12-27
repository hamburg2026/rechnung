import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { inventarDocx, belegName, beschreibungVon } from '../src/inventar.js'

const r = { id: 'a', nr: 7, datum: '2026-03-01', aussteller: 'Müller & Sohn', betrag: 12.5, hashtags: ['Steuer'], kategorie: 'Werbungskosten', kommentar: 'Bürostuhl <schwarz>\nMontage' }

test('Inventarliste: Beschreibung, Belegname und gültiges XML', () => {
  assert.match(belegName(r), /^B2026-007_2026-03-01_/)
  assert.deepEqual(beschreibungVon({ positionen: [{ text: 'Stift', menge: 3 }] }), ['3 × Stift'])
  assert.deepEqual(beschreibungVon({}), [])
  const teile = unzipSync(inventarDocx([r], { jahr: '2026', hashtags: ['Steuer'] }))
  const doc = strFromU8(teile['word/document.xml'])
  assert.ok(doc.includes('Müller &amp; Sohn') && doc.includes('Bürostuhl &lt;schwarz&gt;') && doc.includes('12,50'))
  assert.ok(doc.includes('>B2026-007<'))
  assert.ok(strFromU8(teile['word/_rels/document.xml.rels']).includes(`Belege/${encodeURIComponent(belegName(r))}`))
})
