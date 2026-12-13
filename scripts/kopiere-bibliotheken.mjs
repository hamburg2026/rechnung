// Kopiert Texterkennung (Tesseract) und PDF-Schriften aus node_modules nach public/,
// damit die App sie von der eigenen Adresse lädt – nichts kommt von fremden Servern.
import { cpSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const nm = (p) => join(root, 'node_modules', p)
const ziel = (p) => join(root, 'public', p)

mkdirSync(ziel('ocr'), { recursive: true })
for (const [von, nach] of [
  ['tesseract.js/dist/worker.min.js', 'ocr/worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'ocr/tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'ocr/tesseract-core-simd-lstm.wasm.js'],
  ['@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz', 'ocr/deu.traineddata.gz'],
]) {
  if (!existsSync(nm(von))) throw new Error(`Fehlt: ${von} – bitte npm install ausführen`)
  cpSync(nm(von), ziel(nach))
}
cpSync(nm('pdfjs-dist/standard_fonts'), ziel('pdfjs/standard_fonts'), { recursive: true })
console.log('Texterkennung und PDF-Schriften nach public/ kopiert.')
