import { useMemo, useState } from 'react'
import { zipSync } from 'fflate'
import { useData } from '../DataContext'
import { pdfLaden } from '../db'
import { ablageName, ablageOrdner, sicher } from '../erkennung'
import { groesse } from '../daten'
import { Field, RecCard } from './ui'

export default function Export() {
  const { rechnungen } = useData()
  const jahre = useMemo(() => [...new Set(rechnungen.filter((r) => r.datum).map((r) => r.datum.slice(0, 4)))].sort().reverse(), [rechnungen])
  const [jahr, setJahr] = useState('')
  const [pruefen, setPruefen] = useState(true)
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)

  const auswahl = rechnungen.filter((r) => (r.status === 'sortiert' ? !jahr || r.datum.startsWith(jahr) : pruefen && !jahr))

  async function exportieren() {
    setBusy('Packe …'); setMsg(null)
    try {
      const dateien = {}, belegt = new Set()
      let fehlend = 0, i = 0
      for (const r of auswahl) {
        setBusy(`Packe ${++i} von ${auswahl.length} …`)
        const buf = await pdfLaden(r.id)
        if (!buf) { fehlend++; continue }
        let pfad = r.status === 'sortiert' ? `${ablageOrdner(r)}/${ablageName(r)}` : `_Prüfen/${sicher(r.dateiname.replace(/\.pdf$/i, ''))}.pdf`
        for (let n = 2; belegt.has(pfad); n++) pfad = pfad.replace(/(_\d+)?\.pdf$/, `_${n}.pdf`)
        belegt.add(pfad)
        dateien[`Ablage/${pfad}`] = [new Uint8Array(buf), { level: 0 }]
      }
      setBusy('Erzeuge ZIP …')
      const zip = zipSync(dateien)
      const blob = new Blob([zip], { type: 'application/zip' })
      const name = `Rechnungen${jahr ? `-${jahr}` : ''}-${new Date().toISOString().slice(0, 10)}.zip`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href = url; a.download = name; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      setMsg({ level: 'good', text: `${name} (${groesse(blob.size)}) mit ${belegt.size} Rechnungen heruntergeladen.${fehlend ? ` ${fehlend} PDFs fehlen auf diesem Gerät.` : ''}` })
    } catch (e) { setMsg({ level: 'neutral', text: e.message }) } finally { setBusy(null) }
  }

  return (
    <div className="module">
      <h2>Ablage als ZIP herunterladen</h2>
      <p className="small">Erzeugt die gewohnte Ordnerstruktur <code>Ablage/Jahr/Rechnungssteller/JJJJ-MM-TT_Rechnungssteller.pdf</code> – zum Archivieren, für den Steuerberater oder als zusätzliche Sicherung. Das ZIP ist <strong>nicht verschlüsselt</strong>.</p>
      <div className="form-grid">
        <Field label="Zeitraum">
          <select value={jahr} onChange={(e) => setJahr(e.target.value)}>
            <option value="">Alle Jahre</option>{jahre.map((j) => <option key={j}>{j}</option>)}
          </select>
        </Field>
      </div>
      {!jahr && <label className="check-row small"><input type="checkbox" checked={pruefen} onChange={(e) => setPruefen(e.target.checked)} /> Rechnungen aus „Zu prüfen“ als Ordner <code>_Prüfen</code> mitnehmen</label>}
      <div className="btn-row" style={{ marginTop: '0.75rem' }}>
        <button onClick={exportieren} disabled={!!busy || !auswahl.length}>📦 ZIP mit {auswahl.length} Rechnungen erstellen</button>
      </div>
      {busy && <p className="small muted">⏳ {busy}</p>}
      {msg && <div style={{ marginTop: '0.75rem' }}><RecCard level={msg.level}>{msg.text}</RecCard></div>}
    </div>
  )
}
