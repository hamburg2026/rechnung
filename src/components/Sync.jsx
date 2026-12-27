import { useRef, useState } from 'react'
import { useData } from '../DataContext'
import { lsGet } from '../lsGet'
import { encryptJSON, decryptJSON } from '../crypto'
import { mergeData, COLLECTIONS, COLLECTION_LABELS, defaultDeviceName } from '../sync'
import { schnappschuss, dateienAbgleichen, groesse } from '../daten'
import { Field, RecCard } from './ui'

export const SYNC_FILE = 'rechnung-daten.enc.json'
const fmtTs = (ms) => (ms ? new Date(ms).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : 'nie')

export function syncStatus() {
  const meta = lsGet('syncMeta', {})
  const modified = lsGet('localModifiedAt', 0)
  return { meta, modified, unsaved: modified > (meta.lastExportAt || 0) }
}

function lokaleDaten() {
  const d = {}
  for (const c of COLLECTIONS) d[c] = lsGet(c, [])
  d.settings = lsGet('settings', {})
  d.tombstones = lsGet('tombstones', [])
  return d
}

const canShareFiles = () => {
  try {
    return typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && !!navigator.canShare &&
      navigator.canShare({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] })
  } catch { return false }
}

export default function Sync() {
  const { settings, setSettings } = useData()
  const fileRef = useRef(null)
  const [password, setPassword] = useState(() => lsGet('syncPassword', ''))
  const [remember, setRemember] = useState(() => !!lsGet('syncPassword', ''))
  const [device, setDevice] = useState(settings.deviceName || defaultDeviceName())
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(null)
  const [preview, setPreview] = useState(null)
  const [notice] = useState(() => { const n = sessionStorage.getItem('syncNotice'); sessionStorage.removeItem('syncNotice'); return n })
  const status = syncStatus()
  const share = canShareFiles()

  function rememberPw() {
    if (remember) localStorage.setItem('syncPassword', JSON.stringify(password))
    else localStorage.removeItem('syncPassword')
    if ((settings.deviceName || '') !== device) setSettings({ ...settings, deviceName: device }, { nurLokal: true })
  }

  async function buildFile(melde) {
    if (password.length < 6) throw new Error('Bitte ein Passwort mit mindestens 6 Zeichen eingeben.')
    rememberPw()
    const now = Date.now()
    const data = await schnappschuss({}, melde)
    melde('Verschlüssele …')
    const inner = { version: 2, app: 'rechnung', kind: 'sync', exportedAt: new Date(now).toISOString(), device, modifiedAt: lsGet('localModifiedAt', now), data }
    const wrapper = { ...(await encryptJSON(inner, password)), app: 'rechnung', kind: 'sync' }
    return { file: new File([JSON.stringify(wrapper)], SYNC_FILE, { type: 'application/json' }), now }
  }

  async function exportFile(viaShare) {
    setMsg(null)
    let schritt
    const melde = (t) => { schritt = t; setBusy(t) }
    melde('Bereite vor …')
    try {
      const { file, now } = await buildFile(melde)
      melde('Speichere Datei …')
      if (viaShare) {
        try {
          // nur die Datei teilen: ein zusätzlicher Titel landet bei „In Dateien sichern“ als eigene Textdatei
          await navigator.share({ files: [file] })
        } catch (err) {
          if (err.name === 'AbortError') { setMsg({ level: 'info', text: 'Abgebrochen, es wurde nichts gespeichert.' }); return }
          throw err
        }
      } else {
        const url = URL.createObjectURL(file)
        const a = document.createElement('a'); a.href = url; a.download = SYNC_FILE; a.click()
        setTimeout(() => URL.revokeObjectURL(url), 5000)
      }
      localStorage.setItem('syncMeta', JSON.stringify({ ...lsGet('syncMeta', {}), lastExportAt: now, lastDevice: device }))
      setMsg({ level: 'good', text: `${viaShare
        ? `Gespeichert. Wähle im Teilen-Menü „In Dateien sichern“ → iCloud Drive und ersetze die vorhandene Datei ${SYNC_FILE}.`
        : `Datei ${SYNC_FILE} heruntergeladen. Lege sie in deinen iCloud-Drive-Ordner und ersetze dort die ältere Version.`} (Größe: ${groesse(file.size)})` })
    } catch (err) {
      setMsg({ level: 'neutral', text: `Fehler bei „${schritt}“: ${err.message}` })
    } finally { setBusy(null) }
  }

  async function openFile(file) {
    setBusy('Lese Datei …'); setMsg(null); setPreview(null)
    try {
      const parsed = JSON.parse(await file.text())
      let inner = parsed
      if (parsed.encrypted) {
        if (!password) throw new Error('Bitte zuerst das Passwort eingeben und die Datei erneut wählen.')
        setBusy('Entschlüssele …')
        try { inner = await decryptJSON(parsed, password) } catch { throw new Error('Falsches Passwort oder beschädigte Datei.') }
      }
      const remote = inner.data && typeof inner.data === 'object' ? inner.data : inner
      if (!COLLECTIONS.some((c) => Array.isArray(remote[c]))) throw new Error('Die Datei enthält keine Rechnungsdaten.')
      rememberPw()
      const { data, stats } = mergeData(lokaleDaten(), remote)
      setPreview({ inner, remote, data, stats, localModified: lsGet('localModifiedAt', 0), size: file.size })
    } catch (err) {
      setMsg({ level: 'neutral', text: err.message })
    } finally { setBusy(null) }
  }

  async function applyMerge() {
    const { data, stats, remote } = preview
    setBusy('Übernehme Daten …')
    try {
      for (const c of COLLECTIONS) localStorage.setItem(c, JSON.stringify(data[c]))
      localStorage.setItem('settings', JSON.stringify(data.settings))
      localStorage.setItem('tombstones', JSON.stringify(data.tombstones))
      const { fehlend } = await dateienAbgleichen(data.rechnungen, remote, setBusy)
      const now = Date.now()
      const meta = { ...lsGet('syncMeta', {}), lastImportAt: now, lastImportFile: preview.inner.exportedAt, lastImportDevice: preview.inner.device }
      if (stats.outgoingTotal === 0 && stats.removedTotal === 0) meta.lastExportAt = now
      localStorage.setItem('syncMeta', JSON.stringify(meta))
      if (stats.incomingTotal || stats.removedTotal) localStorage.setItem('localModifiedAt', JSON.stringify(now))
      sessionStorage.setItem('syncNotice', fehlend ? 'fehlend' : stats.outgoingTotal > 0 ? 'export' : 'done')
      sessionStorage.setItem('startView', 'sync')
      window.location.reload()
    } catch (err) {
      setMsg({ level: 'neutral', text: `Fehler beim Übernehmen: ${err.message}` }); setBusy(null)
    }
  }


  const statLines = (obj) => COLLECTIONS.filter((c) => obj[c].added || obj[c].updated)
    .map((c) => `${COLLECTION_LABELS[c]}: ${obj[c].added ? `${obj[c].added} neu` : ''}${obj[c].added && obj[c].updated ? ', ' : ''}${obj[c].updated ? `${obj[c].updated} geändert` : ''}`)

  return (
    <>
      <div className="module">
        <h2>Abgleich über iCloud Drive</h2>
        <p className="small">Alle Geräte nutzen eine gemeinsame, verschlüsselte Datei <strong>{SYNC_FILE}</strong> in deinem iCloud Drive – mit allen Rechnungs-PDFs. Beim Einlesen führt die App die Daten zusammen: Neue Rechnungen von beiden Geräten bleiben erhalten, bei Änderungen gewinnt die neuere, Gelöschtes kommt nicht zurück.</p>
        <ol className="small steps">
          <li><strong>Vor dem Arbeiten:</strong> „Aus iCloud einlesen“ und die Datei wählen.</li>
          <li><strong>Nach dem Arbeiten:</strong> „In iCloud sichern“ und die vorhandene Datei ersetzen.</li>
        </ol>
        {notice === 'export' && <RecCard level="neutral"><strong>Zusammengeführt.</strong> Dieses Gerät hatte Daten, die in der Datei noch fehlten. Bitte jetzt „In iCloud sichern“, damit alle Geräte den vollständigen Stand bekommen.</RecCard>}
        {notice === 'done' && <RecCard level="good"><strong>Abgleich abgeschlossen.</strong> Dieses Gerät und die Datei haben jetzt den gleichen Stand.</RecCard>}
        {notice === 'fehlend' && <RecCard level="neutral"><strong>Zusammengeführt, aber einzelne PDFs fehlen.</strong> Die Datei enthielt nicht zu allen Rechnungen die PDF. Bitte auf dem Gerät, das sie hat, „In iCloud sichern“ und hier erneut einlesen.</RecCard>}
        <div className="form-grid" style={{ marginTop: '0.75rem' }}>
          <Field label="Passwort für die Datei" hint="Auf allen Geräten das gleiche Passwort verwenden">
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
          <Field label="Name dieses Geräts"><input value={device} onChange={(e) => setDevice(e.target.value)} /></Field>
        </div>
        <label className="check-row small"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Passwort auf diesem Gerät merken (bequemer, aber jeder mit Zugriff auf diesen Browser kann die Datei dann öffnen)</label>
        <div className="btn-row" style={{ marginTop: '0.75rem' }}>
          <button onClick={() => fileRef.current?.click()} disabled={!!busy}>⬇︎ Aus iCloud einlesen</button>
          {share && <button onClick={() => exportFile(true)} disabled={!!busy}>⬆︎ In iCloud sichern</button>}
          <button className={share ? 'btn-secondary' : ''} onClick={() => exportFile(false)} disabled={!!busy}>{share ? 'Als Datei herunterladen' : '⬆︎ In iCloud sichern (Datei speichern)'}</button>
          <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }}
            onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) openFile(f) }} />
        </div>
        {!share && <p className="muted small">Am Mac: Safari fragt je nach Einstellung nach dem Speicherort; sonst die Datei aus „Downloads“ in den iCloud-Drive-Ordner ziehen und die alte ersetzen.</p>}
        {busy && <p className="small muted" style={{ marginTop: '0.75rem' }}>⏳ {busy}</p>}
        {msg && <div style={{ marginTop: '0.75rem' }}><RecCard level={msg.level}>{msg.text}</RecCard></div>}
      </div>

      {preview && (
        <div className="module">
          <h2>Vorschau des Abgleichs</h2>
          <p className="small">Datei vom <strong>{new Date(preview.inner.exportedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}</strong>{preview.inner.device ? `, gespeichert auf ${preview.inner.device}` : ''} ({groesse(preview.size)}). Daten auf diesem Gerät zuletzt geändert: {fmtTs(preview.localModified)}.</p>
          {(preview.inner.modifiedAt || 0) > preview.localModified
            ? <RecCard level="stay">Die Datei ist neuer als die Daten auf diesem Gerät.</RecCard>
            : preview.localModified > (preview.inner.modifiedAt || 0)
              ? <RecCard level="neutral">Dieses Gerät hat neuere Änderungen als die Datei.</RecCard>
              : <RecCard level="info">Datei und Gerät haben denselben Änderungsstand.</RecCard>}
          <div className="two-col" style={{ marginTop: '0.75rem' }}>
            <div>
              <h3 className="subhead">Wird übernommen</h3>
              {statLines(preview.stats.incoming).length || preview.stats.removedTotal
                ? <ul className="notes">{statLines(preview.stats.incoming).map((l) => <li key={l}>{l}</li>)}{preview.stats.removedTotal > 0 && <li>{preview.stats.removedTotal} auf einem anderen Gerät gelöscht</li>}</ul>
                : <p className="muted small">Nichts Neues in der Datei.</p>}
            </div>
            <div>
              <h3 className="subhead">Fehlt noch in der Datei</h3>
              {statLines(preview.stats.outgoing).length
                ? <ul className="notes">{statLines(preview.stats.outgoing).map((l) => <li key={l}>{l}</li>)}</ul>
                : <p className="muted small">Nichts, die Datei enthält alles von diesem Gerät.</p>}
            </div>
          </div>
          <div className="btn-row" style={{ marginTop: '1rem' }}>
            <button onClick={applyMerge} disabled={!!busy}>Zusammenführen</button>
            <button className="btn-secondary" onClick={() => setPreview(null)} disabled={!!busy}>Abbrechen</button>
          </div>
        </div>
      )}

      <div className="module">
        <h2>Status</h2>
        <table>
          <tbody>
            <tr><td>Letzte Änderung auf diesem Gerät</td><td>{fmtTs(status.modified)}</td></tr>
            <tr><td>Zuletzt in iCloud gesichert</td><td>{fmtTs(status.meta.lastExportAt)}</td></tr>
            <tr><td>Zuletzt aus iCloud eingelesen</td><td>{fmtTs(status.meta.lastImportAt)}{status.meta.lastImportDevice ? ` (Datei von ${status.meta.lastImportDevice})` : ''}</td></tr>
          </tbody>
        </table>
        {status.unsaved && status.modified > 0 && <p className="small" style={{ marginTop: '0.5rem' }}>⚠︎ Es gibt Änderungen, die noch nicht in iCloud gesichert sind.</p>}
      </div>
    </>
  )
}
