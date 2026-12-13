// Abgleich zwischen Geräten über eine gemeinsame Datei (z. B. in iCloud Drive) – übernommen aus der Energie-App.
// Jeder Datensatz trägt `updatedAt`; Löschungen werden als Löschvermerk (`tombstones`) gemerkt,
// damit beim Zusammenführen nichts Gelöschtes zurückkommt und nichts Neues verloren geht.

export const COLLECTIONS = ['rechnungen', 'regeln']
export const COLLECTION_LABELS = { rechnungen: 'Rechnungen', regeln: 'Rechnungssteller-Regeln' }

const strip = (r) => { const { updatedAt, ...rest } = r; return JSON.stringify(rest) }

// Vergleicht alten und neuen Stand einer Liste, stempelt geänderte Einträge und liefert gelöschte IDs.
export function stampChanges(prev = [], next = [], now = Date.now()) {
  const before = new Map(prev.map((r) => [r.id, r]))
  const stamped = next.map((r) => {
    const old = before.get(r.id)
    if (!old || strip(old) !== strip(r)) return { ...r, updatedAt: now }
    return r.updatedAt === old.updatedAt ? r : { ...r, updatedAt: old.updatedAt }
  })
  const ids = new Set(next.map((r) => r.id))
  const removed = prev.filter((r) => !ids.has(r.id)).map((r) => r.id)
  const changed = removed.length > 0 || next.some((r) => { const old = before.get(r.id); return !old || strip(old) !== strip(r) })
  return { stamped, removed, changed }
}

function mergeTombstones(a = [], b = []) {
  const m = new Map()
  for (const t of [...a, ...b]) {
    const k = `${t.coll}:${t.id}`
    if (!m.has(k) || m.get(k).at < t.at) m.set(k, t)
  }
  return [...m.values()]
}

// Führt lokale Daten mit Daten aus der Datei zusammen.
// stats.incoming: was das Gerät aus der Datei übernimmt; stats.outgoing: was der Datei noch fehlt.
export function mergeData(local, remote) {
  const tombstones = mergeTombstones(local.tombstones, remote.tombstones)
  const dead = new Map(tombstones.map((t) => [`${t.coll}:${t.id}`, t.at]))
  const out = { tombstones }
  const stats = { incoming: {}, outgoing: {}, removed: {} }
  for (const c of COLLECTIONS) {
    const L = new Map((local[c] || []).map((r) => [r.id, r]))
    const R = new Map((remote[c] || []).map((r) => [r.id, r]))
    const s = { added: 0, updated: 0 }, o = { added: 0, updated: 0 }
    let removed = 0
    const result = []
    for (const id of new Set([...L.keys(), ...R.keys()])) {
      const l = L.get(id), r = R.get(id)
      const lt = l?.updatedAt || 0, rt = r?.updatedAt || 0
      const pick = l && r ? (rt > lt ? r : l) : r || l
      const d = dead.get(`${c}:${id}`)
      if (d != null && d >= (pick.updatedAt || 0)) { if (l) removed++; continue }
      if (l && r) { if (rt > lt) s.updated++; else if (lt > rt) o.updated++ }
      else if (r) s.added++
      else o.added++
      result.push(pick)
    }
    out[c] = result
    stats.incoming[c] = s; stats.outgoing[c] = o; stats.removed[c] = removed
  }
  const ls = local.settings || {}, rs = remote.settings || {}
  out.settings = (rs.updatedAt || 0) > (ls.updatedAt || 0) ? { ...ls, ...rs, deviceName: ls.deviceName } : ls
  const total = (o) => Object.values(o).reduce((a, x) => a + x.added + x.updated, 0)
  stats.incomingTotal = total(stats.incoming)
  stats.outgoingTotal = total(stats.outgoing)
  stats.removedTotal = Object.values(stats.removed).reduce((a, x) => a + x, 0)
  return { data: out, stats }
}

export function defaultDeviceName() {
  if (typeof navigator === 'undefined') return 'Gerät'
  const ua = navigator.userAgent
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad'
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/Macintosh/.test(ua)) return 'Mac'
  if (/Windows/.test(ua)) return 'Windows-PC'
  if (/Android/.test(ua)) return 'Android'
  return 'Gerät'
}
