// Zeitraum: '' = alles, "2026" = ein Jahr, '12m' / '24m' = laufender Monat und die 11 bzw. 23 davor,
// "2020:2026" = eigener Bereich von Jahr bis Jahr
export const bereich = (z) => { const m = /^(\d{4}):(\d{4})$/.exec(z || ''); return m ? [m[1], m[2]].sort() : null }
const monatsKey = (jahr, monat) => `${jahr}-${String(monat).padStart(2, '0')}`

// Alle Monate des Zeitraums ("2026-03"), leer bei „Alle Jahre“
export function zeitraumMonate(z, heute = new Date()) {
  if (!z) return []
  const n = z === '12m' ? 12 : z === '24m' ? 24 : 0
  if (n) {
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(heute.getFullYear(), heute.getMonth() - (n - 1 - i), 1)
      return monatsKey(d.getFullYear(), d.getMonth() + 1)
    })
  }
  const [von, bis] = bereich(z) || [z, z]
  return Array.from({ length: (bis - von + 1) * 12 }, (_, i) => monatsKey(+von + Math.floor(i / 12), (i % 12) + 1))
}

export function imZeitraum(datum, z, heute) {
  if (!z) return true
  const m = zeitraumMonate(z, heute)
  const k = (datum || '').slice(0, 7)
  return k >= m[0] && k <= m[m.length - 1]
}

export function zeitraumName(z) {
  const b = bereich(z)
  if (b) return b[0] === b[1] ? b[0] : `${b[0]}–${b[1]}`
  return z === '12m' ? 'letzte 12 Monate' : z === '24m' ? 'letzte 2 Jahre' : z || 'gesamt'
}
