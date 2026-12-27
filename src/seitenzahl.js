// Seitenzahl je Rechnung. Ältere Rechnungen haben sie nicht gespeichert: dann wird sie aus der PDF
// gelesen und nur auf diesem Gerät gemerkt – die Rechnungsdaten selbst bleiben unverändert.
import { useCallback, useEffect, useState } from 'react'
import { lsGet } from './lsGet'
import { pdfLaden } from './db'
import { ladePdf } from './pdf'

export function useSeitenzahlen(rechnungen) {
  const [cache, setCache] = useState(() => lsGet('seitenzahlen', {}))
  const offen = rechnungen.filter((r) => !r.seiten && cache[r.id] === undefined).map((r) => r.id)
  const schluessel = offen.join()

  useEffect(() => {
    if (!offen.length) return
    let abbruch = false
    ;(async () => {
      let neu = {}
      const merken = () => {
        const stapel = neu; neu = {}
        setCache((alt) => {
          const n = { ...alt, ...stapel }
          // nur gefundene Zahlen dauerhaft speichern, eine fehlende PDF kann später noch kommen
          try { localStorage.setItem('seitenzahlen', JSON.stringify(Object.fromEntries(Object.entries(n).filter(([, v]) => v > 0)))) } catch { /* voll */ }
          return n
        })
      }
      for (const id of offen) {
        if (abbruch) return
        try {
          const buf = await pdfLaden(id)
          if (buf) { const pdf = await ladePdf(buf); neu[id] = pdf.numPages; await pdf.destroy() } else neu[id] = 0
        } catch { neu[id] = 0 }
        if (Object.keys(neu).length >= 25) merken()
      }
      merken()
    })()
    return () => { abbruch = true }
  }, [schluessel]) // eslint-disable-line react-hooks/exhaustive-deps

  return useCallback((r) => r.seiten || cache[r.id] || null, [cache])
}
