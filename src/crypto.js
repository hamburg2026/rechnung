// AES-256-GCM mit PBKDF2-Schlüssel (200.000 Runden) – gleiches Format wie die Datensicherung der Finance-App.

async function deriveKey(password, salt) {
  const enc = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' },
    keyMaterial, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}
const fromBase64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0))

// gzip mit Bordmitteln des Browsers (Safari ab 16.4); ohne sie bleibt die Datei unkomprimiert.
// Die Daten fließen stückweise aus dem Speicher – nicht über einen Blob, den Safari bei
// großen Mengen mit „The I/O read operation failed“ nicht mehr lesen kann.
const STUECK = 1 << 20
async function durch(bytes, stream) {
  let pos = 0
  const quelle = new ReadableStream({
    pull(c) {
      if (pos >= bytes.length) return c.close()
      c.enqueue(bytes.slice(pos, pos + STUECK)); pos += STUECK
    },
  })
  const leser = quelle.pipeThrough(stream).getReader()
  const teile = []
  let laenge = 0
  for (;;) {
    const { done, value } = await leser.read()
    if (done) break
    teile.push(value); laenge += value.length
  }
  const alles = new Uint8Array(laenge)
  let an = 0
  for (const t of teile) { alles.set(t, an); an += t.length }
  return alles
}

export async function encryptJSON(obj, password) {
  let plaintext = new TextEncoder().encode(JSON.stringify(obj))
  // vor dem Verschlüsseln komprimieren – danach ließe sich nichts mehr sparen.
  // Scheitert das, wird trotzdem gesichert, nur eben größer.
  let gzip = false
  if (typeof CompressionStream !== 'undefined') {
    try { plaintext = await durch(plaintext, new CompressionStream('gzip')); gzip = true } catch (e) { console.warn('Komprimieren nicht möglich', e) }
  }
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt)
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  return { version: 2, encrypted: true, ...(gzip && { compression: 'gzip' }), salt: toBase64(salt), iv: toBase64(iv), payload: toBase64(encrypted) }
}

export async function decryptJSON(wrapper, password) {
  const key = await deriveKey(password, fromBase64(wrapper.salt))
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(wrapper.iv) }, key, fromBase64(wrapper.payload))
  const bytes = wrapper.compression === 'gzip' ? await durch(new Uint8Array(decrypted), new DecompressionStream('gzip')) : decrypted
  return JSON.parse(new TextDecoder().decode(bytes))
}
