import { useRef, useState } from 'react'
import { useAktionen } from '../aktionen'
import { dauerhaftAnfordern } from '../db'
import { RecCard } from './ui'
import { lsGet } from '../lsGet'
import Detail from './Detail'

const ZEICHEN = { sortiert: '✓', pruefen: '?', doppelt: '=', fehler: '✕', 'läuft': '⏳' }
const ordnerWahlMoeglich = () => typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input') && !/iPhone|iPad/.test(navigator.userAgent)

// ablage: statt der Ablagezone die einmalige Übernahme der Mac-Ablage (unter „Datensicherung“)
export default function Hinzufuegen({ onNavigate, ablage }) {
  const merker = ablage ? 'letzterImportAblage' : 'letzterImport'
  const { hinzufuegen } = useAktionen()
  const dateiRef = useRef(null), ordnerRef = useRef(null)
  // letztes Ergebnis bleibt erhalten, auch wenn man die Seite verlässt (nur auf diesem Gerät)
  const [zeilen, setZeilenRoh] = useState(() => lsGet(merker, []).map((x) => (x.status === 'läuft' ? { ...x, status: 'fehler', info: 'abgebrochen' } : x)))
  const setZeilen = (f) => setZeilenRoh((alt) => { const n = typeof f === 'function' ? f(alt) : f; try { localStorage.setItem(merker, JSON.stringify(n)) } catch { /* voll */ } return n })
  const [filter, setFilter] = useState('alle')
  const [offen, setOffen] = useState(null)
  const [laeuft, setLaeuft] = useState(false)
  const [ziehen, setZiehen] = useState(false)
  const [nurSeite1, setNurSeite1] = useState(() => lsGet('ocrNurSeite1', false))
  const waehleSeiten = (an) => { setNurSeite1(an); localStorage.setItem('ocrNurSeite1', JSON.stringify(an)) }

  async function starte(liste) {
    if (!liste.length || laeuft) return
    setLaeuft(true)
    dauerhaftAnfordern()
    setFilter('alle')
    setZeilen(liste.map((d) => ({ name: d.pfad || d.file.name, status: 'läuft', info: 'wartet …' })))
    await hinzufuegen(liste, (i, z) => setZeilen((alt) => { const n = [...alt]; n[i] = z; return n }))
    setLaeuft(false)
  }

  const pdfs = (files) => Array.from(files).filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf')
  function dateienGewaehlt(files) { starte(pdfs(files).map((file) => ({ file }))) }
  function ordnerGewaehlt(files) {
    // Pfad ohne den gewählten Ablageordner selbst: "Ablage/2021/Apple/x.pdf" → "2021/Apple/x.pdf"
    starte(pdfs(files).map((file) => ({ file, pfad: file.webkitRelativePath.split('/').slice(1).join('/') })))
  }

  const z = (s) => zeilen.filter((x) => x.status === s).length
  const fertig = !laeuft && zeilen.length > 0

  return (
    <>
      {!ablage && (
        <div className="module">
          <h2>Rechnungen hinzufügen</h2>
          <div
            className={`ablagezone${ziehen ? ' aktiv' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setZiehen(true) }}
            onDragLeave={() => setZiehen(false)}
            onDrop={(e) => { e.preventDefault(); setZiehen(false); dateienGewaehlt(e.dataTransfer.files) }}
            onClick={() => !laeuft && dateiRef.current?.click()}
            role="button"
          >
            <div className="ablagezone-icon">📄</div>
            <strong>PDFs auswählen</strong>
            <span className="muted small">oder hierher ziehen – auch mehrere auf einmal</span>
          </div>
          <input ref={dateiRef} type="file" accept="application/pdf,.pdf" multiple style={{ display: 'none' }}
            onChange={(e) => { dateienGewaehlt(e.target.files); e.target.value = '' }} />
          <label className="scan-option">
            <input type="checkbox" className="kasten" checked={nurSeite1} disabled={laeuft} onChange={(e) => waehleSeiten(e.target.checked)} />
            <span>Bei Scans nur die erste Seite erkennen (schneller)<small className="muted">Steht der Betrag erst auf einer späteren Seite, fehlt er oder ist falsch. PDFs mit echtem Text werden immer ganz gelesen.</small></span>
          </label>
          <p className="small muted" style={{ marginTop: '0.75rem' }}>
            Die App liest jede Rechnung direkt auf diesem Gerät: Text der PDF, bei E-Rechnungen die eingebetteten Daten, bei Scans die Texterkennung. Nichts wird hochgeladen. Rechnungen, die schon vorhanden sind, werden erkannt und übersprungen.
          </p>
        </div>
      )}

      {ablage && ordnerWahlMoeglich() && (
        <div className="module">
          <h2>Bestehende Ablage vom Mac übernehmen</h2>
          <p className="small">Wähle deinen Ablageordner (z. B. <code>Dokumente/Rechnungen/Ablage</code>). Bereits abgelegte Rechnungen werden übernommen wie sie sind: <strong>Rechnungssteller = Ordnername</strong>, <strong>Datum = Anfang des Dateinamens</strong> (<code>2021-09-24_…</code> oder <code>20210924_…</code>). Dateien ohne Datum im Namen und aus <code>_Prüfen</code> werden neu erkannt, <code>_Duplikate</code> übersprungen.</p>
          <p className="small muted"><strong>Unterschied zum normalen Import</strong> unter „Hinzufügen“: Dort erkennt die App Rechnungssteller und Datum aus dem Text der Rechnung. Hier gelten Ordner- und Dateiname. Gedacht ist das für den einmaligen Umzug eines schon sortierten Archivs.</p>
          <button className="btn-secondary" onClick={() => ordnerRef.current?.click()} disabled={laeuft}>📁 Ablageordner wählen …</button>
          <input ref={ordnerRef} type="file" webkitdirectory="" directory="" multiple style={{ display: 'none' }}
            onChange={(e) => { ordnerGewaehlt(e.target.files); e.target.value = '' }} />
        </div>
      )}

      {zeilen.length > 0 && (
        <div className="module">
          <div className="module-head">
            <h2>{laeuft ? 'Wird verarbeitet …' : 'Ergebnis'}</h2>
            <span className="small muted">{z('sortiert')} abgelegt · {z('pruefen')} zu prüfen · {z('doppelt')} übersprungen{z('fehler') ? ` · ${z('fehler')} Fehler` : ''}</span>
          </div>
          {!laeuft && (
            <div className="filter-chips">
              {[['alle', 'Alle', zeilen.length], ['sortiert', '✓ Abgelegt', z('sortiert')], ['pruefen', '? Zu prüfen', z('pruefen')], ['doppelt', '= Übersprungen', z('doppelt')], ['fehler', '✕ Fehler', z('fehler')]]
                .filter(([k, , n]) => k === 'alle' || n > 0)
                .map(([k, l, n]) => <button key={k} className={`filter-chip${filter === k ? ' an' : ''}`} onClick={() => setFilter(k)}>{l} <b>{n}</b></button>)}
            </div>
          )}
          <ul className="fortschritt">
            {zeilen.map((x, i) => (filter === 'alle' || x.status === filter) && (
              <li key={i} className={`fs-${x.status === 'läuft' ? 'laeuft' : x.status}`}>
                <span className="fs-zeichen">{ZEICHEN[x.status]}</span>
                <span className="fs-name" title={x.name}>{x.name}</span>
                <span className="fs-info" title={x.info}>{x.info}
                  {x.id && x.status !== 'läuft' && <> · <button className="link" onClick={() => setOffen(x.id)}>ansehen</button></>}
                </span>
              </li>
            ))}
          </ul>
          {!laeuft && z('doppelt') > 0 && <p className="small muted" style={{ marginTop: '0.5rem' }}>Übersprungen werden Dateien, deren Inhalt schon in der App ist (gleiche Rechnung unter anderem Namen oder in zwei Ordnern), und der Ordner <code>_Duplikate</code> der Mac-Ablage. Es geht dabei nichts verloren.</p>}
          {fertig && z('pruefen') > 0 && (
            <div style={{ marginTop: '0.75rem' }}>
              <RecCard level="neutral">
                {z('pruefen')} {z('pruefen') === 1 ? 'Rechnung konnte' : 'Rechnungen konnten'} nicht eindeutig zugeordnet werden.{' '}
                <button className="link" onClick={() => onNavigate('pruefen')}>Jetzt ansehen</button> – dort Datum und Rechnungssteller eintragen oder eine Regel anlegen.
              </RecCard>
            </div>
          )}
          {offen && <Detail id={offen} onClose={() => setOffen(null)} />}
          {fertig && z('pruefen') === 0 && z('sortiert') > 0 && (
            <div style={{ marginTop: '0.75rem' }}><RecCard level="good">Alles abgelegt. <button className="link" onClick={() => onNavigate('rechnungen')}>Zu den Rechnungen</button></RecCard></div>
          )}
        </div>
      )}
    </>
  )
}
