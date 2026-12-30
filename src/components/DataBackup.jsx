import Hinzufuegen from './Hinzufuegen'
import { useEffect, useRef, useState } from 'react'
import { encryptJSON, decryptJSON } from '../crypto'
import { schnappschuss, wiederherstellen, groesse } from '../daten'
import { speicherInfo, dauerhaftAnfordern } from '../db'
import { Field, RecCard, Modal } from './ui'

const BEREICHE = [
  { key: 'rechnungen', label: 'Rechnungen mit allen PDFs' },
  { key: 'regeln', label: 'Rechnungssteller-Regeln' },
  { key: 'settings', label: 'Einstellungen' },
]
const heute = () => new Date().toISOString().slice(0, 10)

function herunterladen(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export default function DataBackup({ onNavigate }) {
  const fileRef = useRef(null)
  const [pw, setPw] = useState('')
  const [zeigen, setZeigen] = useState(false)
  const [wahl, setWahl] = useState({ rechnungen: true, regeln: true, settings: true })
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  const [restore, setRestore] = useState(null)
  const [speicher, setSpeicher] = useState(null)

  useEffect(() => { speicherInfo().then(setSpeicher) }, [])

  async function exportieren() {
    setMsg(null)
    let schritt
    const melde = (t) => { schritt = t; setBusy(t) }
    melde('Bereite vor …')
    try {
      const data = await schnappschuss(wahl, melde)
      const inner = { version: 2, app: 'rechnung', exportedAt: new Date().toISOString(), data }
      let blob, name
      if (pw) {
        melde('Verschlüssele …')
        blob = new Blob([JSON.stringify(await encryptJSON(inner, pw))], { type: 'application/json' })
        name = `rechnung-sicherung-${heute()}.enc.json`
      } else {
        blob = new Blob([JSON.stringify(inner)], { type: 'application/json' })
        name = `rechnung-sicherung-${heute()}.json`
      }
      melde('Speichere Datei …')
      herunterladen(blob, name)
      setMsg({ level: 'good', text: `Sicherung ${name} (${groesse(blob.size)}) wurde heruntergeladen${pw ? ' – verschlüsselt' : ' – unverschlüsselt'}.` })
    } catch (e) {
      setMsg({ level: 'neutral', text: `Fehler bei „${schritt}“: ${e.message}` })
    } finally { setBusy(null) }
  }

  async function dateiGewaehlt(f) {
    try {
      const parsed = JSON.parse(await f.text())
      setRestore({ parsed, inner: parsed.encrypted ? null : parsed, pw: '', fehler: null, wahl: { rechnungen: true, regeln: true, settings: true } })
    } catch { setMsg({ level: 'neutral', text: 'Die Sicherungsdatei konnte nicht gelesen werden.' }) }
  }

  async function entschluesseln() {
    try {
      const inner = await decryptJSON(restore.parsed, restore.pw)
      setRestore((r) => ({ ...r, inner, fehler: null }))
    } catch { setRestore((r) => ({ ...r, fehler: 'Falsches Passwort oder beschädigte Datei.' })) }
  }

  async function zurueckspielen() {
    const data = restore.inner.data || restore.inner
    if (!Array.isArray(data.rechnungen) && !Array.isArray(data.regeln)) { setRestore((r) => ({ ...r, fehler: 'Die Datei enthält keine Rechnungsdaten.' })); return }
    setBusy('Stelle wieder her …')
    try {
      await wiederherstellen(data, restore.wahl, setBusy)
      sessionStorage.setItem('startView', 'uebersicht')
      window.location.reload()
    } catch (e) { setBusy(null); setRestore((r) => ({ ...r, fehler: e.message })) }
  }

  const rData = restore?.inner ? (restore.inner.data || restore.inner) : null

  return (
    <>
      <div className="module">
        <h2>Sicherung erstellen</h2>
        <p className="small">Speichert alle Rechnungen samt PDFs in einer Datei – mit Passwort verschlüsselt (AES-256-GCM, PBKDF2 mit 200.000 Runden, gleiches Format wie Energie- und Finance-App). Ohne Passwort ist die Datei für jeden lesbar.</p>
        <div className="chip-row">
          {BEREICHE.map((b) => (
            <label key={b.key} className={`check-chip${wahl[b.key] ? ' on' : ''}`}>
              <input type="checkbox" checked={wahl[b.key]} onChange={(e) => setWahl({ ...wahl, [b.key]: e.target.checked })} /> {b.label}
            </label>
          ))}
        </div>
        <div className="form-grid">
          <Field label="Passwort (empfohlen)" hint="Ohne Passwort kann die Sicherung nicht wiederhergestellt werden – gut aufbewahren">
            <input type={zeigen ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
          </Field>
        </div>
        <label className="check-row small"><input type="checkbox" checked={zeigen} onChange={(e) => setZeigen(e.target.checked)} /> Passwort anzeigen</label>
        <div className="btn-row" style={{ marginTop: '0.75rem' }}>
          <button onClick={exportieren} disabled={!!busy || !Object.values(wahl).some(Boolean)}>💾 {pw ? 'Verschlüsselte Sicherung herunterladen' : 'Sicherung herunterladen (unverschlüsselt)'}</button>
          <button className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={!!busy}>Sicherung wiederherstellen …</button>
          <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }}
            onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) dateiGewaehlt(f) }} />
        </div>
        {busy && <p className="small muted" style={{ marginTop: '0.75rem' }}>⏳ {busy}</p>}
        {msg && <div style={{ marginTop: '0.75rem' }}><RecCard level={msg.level}>{msg.text}</RecCard></div>}
      </div>

      <div className="module">
        <h2>Speicher auf diesem Gerät</h2>
        <table><tbody>
          <tr><td>Belegt (App gesamt)</td><td>{groesse(speicher?.belegt)}</td></tr>
          <tr><td>Verfügbar für die App</td><td>{groesse(speicher?.frei)}</td></tr>
          <tr><td>Vor automatischem Löschen geschützt</td><td>{speicher?.dauerhaft ? 'ja' : 'nein'}</td></tr>
        </tbody></table>
        {!speicher?.dauerhaft && (
          <>
            <p className="small" style={{ marginTop: '0.75rem' }}>Browser dürfen Website-Daten bei Platzmangel oder längerer Nichtbenutzung löschen (Safari nach 7 Tagen, außer die App ist zum Home-Bildschirm hinzugefügt). Deshalb: App installieren (Teilen → Zum Home-Bildschirm) und regelmäßig in iCloud sichern.</p>
            <button className="btn-secondary" style={{ marginTop: '0.5rem' }} onClick={async () => { await dauerhaftAnfordern(); setSpeicher(await speicherInfo()) }}>Dauerhaften Speicher anfordern</button>
          </>
        )}
      </div>

      {restore && (
        <Modal titel="Sicherung wiederherstellen" onClose={busy ? undefined : () => setRestore(null)}>
          {!restore.inner ? (
            <>
              <p className="small">Die Sicherung ist verschlüsselt.</p>
              <Field label="Passwort"><input type="password" autoFocus value={restore.pw} onChange={(e) => setRestore({ ...restore, pw: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && entschluesseln()} /></Field>
              <div className="btn-row" style={{ marginTop: '0.75rem' }}><button onClick={entschluesseln}>Entschlüsseln</button></div>
            </>
          ) : (
            <>
              {restore.inner.exportedAt && <p className="small muted">Erstellt am {new Date(restore.inner.exportedAt).toLocaleString('de-DE')}</p>}
              <p className="small">Die gewählten Bereiche werden auf diesem Gerät <strong>ersetzt</strong>:</p>
              {BEREICHE.filter((b) => rData[b.key]).map((b) => (
                <label key={b.key} className="check-row">
                  <input type="checkbox" checked={restore.wahl[b.key]} onChange={(e) => setRestore({ ...restore, wahl: { ...restore.wahl, [b.key]: e.target.checked } })} />
                  {b.label}{b.key === 'rechnungen' ? ` (${rData.rechnungen.length})` : b.key === 'regeln' ? ` (${rData.regeln.length})` : ''}
                </label>
              ))}
              <div className="btn-row" style={{ marginTop: '0.75rem' }}>
                <button onClick={zurueckspielen} disabled={!!busy}>Wiederherstellen</button>
                <button className="btn-secondary" onClick={() => setRestore(null)} disabled={!!busy}>Abbrechen</button>
              </div>
              {busy && <p className="small muted">⏳ {busy}</p>}
            </>
          )}
          {restore.fehler && <p className="form-error" style={{ marginTop: '0.5rem' }}>{restore.fehler}</p>}
        </Modal>
      )}
      <Hinzufuegen ablage onNavigate={onNavigate} />
    </>
  )
}
