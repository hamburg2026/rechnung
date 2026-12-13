import { useEffect, useMemo, useState } from 'react'
import { useData } from '../DataContext'
import { speicherInfo } from '../db'
import { groesse } from '../daten'
import { syncStatus } from './Sync'
import { Stat, Ava, Empty, RecCard, fmtDatum } from './ui'
import Detail from './Detail'

export default function Uebersicht({ onNavigate }) {
  const { rechnungen, zuPruefen } = useData()
  const [speicher, setSpeicher] = useState(null)
  const [offen, setOffen] = useState(null)
  useEffect(() => { speicherInfo().then(setSpeicher) }, [rechnungen.length])

  const s = useMemo(() => {
    const sortiert = rechnungen.filter((r) => r.status === 'sortiert')
    const jahre = {}, aus = {}
    for (const r of sortiert) { jahre[r.datum.slice(0, 4)] = (jahre[r.datum.slice(0, 4)] || 0) + 1; aus[r.aussteller] = (aus[r.aussteller] || 0) + 1 }
    return {
      sortiert: sortiert.length,
      jahre: Object.entries(jahre).sort((a, b) => a[0].localeCompare(b[0])).slice(-8),
      aussteller: Object.entries(aus).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de')),
      neu: [...rechnungen].sort((a, b) => (b.hinzugefuegt || 0) - (a.hinzugefuegt || 0)).slice(0, 6),
      bytes: rechnungen.reduce((x, r) => x + (r.groesse || 0), 0),
    }
  }, [rechnungen])
  const maxJ = Math.max(1, ...s.jahre.map((j) => j[1]))
  const top = s.aussteller.slice(0, 8), maxA = Math.max(1, ...top.map((a) => a[1]))
  const sync = syncStatus()

  if (!rechnungen.length) return (
    <div className="module">
      <h2>Willkommen</h2>
      <p>Hier legst du Rechnungen ab – erkannt und benannt nach Datum und Rechnungssteller, direkt auf deinem Gerät. Nichts verlässt das Gerät, außer du sicherst bewusst in deine iCloud.</p>
      <ol className="steps">
        <li>Unter <button className="link" onClick={() => onNavigate('regeln')}>Rechnungssteller</button> die <code>regeln.json</code> vom Mac übernehmen oder Regeln anlegen.</li>
        <li>Unter <button className="link" onClick={() => onNavigate('hinzufuegen')}>Hinzufügen</button> PDFs laden – oder am Mac die bestehende Ablage übernehmen.</li>
        <li>Unter <button className="link" onClick={() => onNavigate('sync')}>iCloud-Abgleich</button> sichern, damit iPhone und iPad denselben Stand bekommen.</li>
      </ol>
      <button onClick={() => onNavigate('hinzufuegen')}>➕ Rechnungen hinzufügen</button>
    </div>
  )

  return (
    <>
      {sync.unsaved && sync.modified > 0 && <div className="banner banner-info"><span>Es gibt Änderungen, die noch nicht in iCloud gesichert sind.</span><button onClick={() => onNavigate('sync')}>Jetzt sichern</button></div>}
      <div className="dashboard-grid">
        <Stat label="Rechnungen abgelegt" value={s.sortiert} onClick={() => onNavigate('rechnungen')} />
        <Stat label="Rechnungssteller" value={s.aussteller.length} onClick={() => onNavigate('regeln')} />
        <Stat label="Zu prüfen" value={zuPruefen} accent={zuPruefen ? '#b45309' : undefined} onClick={() => onNavigate('pruefen')} />
        <Stat label="PDFs gesamt" value={groesse(s.bytes)} sub={speicher?.belegt ? `App belegt ${groesse(speicher.belegt)}` : null} />
      </div>
      <div className="dash-grid">
        <div className="module">
          <h2>Rechnungen je Jahr</h2>
          {s.jahre.length ? (
            <div className="saeulen">
              {s.jahre.map(([j, n]) => (
                <button key={j} className="saeule" onClick={() => onNavigate('rechnungen', { jahr: j })}>
                  <b>{n}</b><i style={{ height: `${Math.max(4, (n / maxJ) * 120)}px` }} /><small>{j}</small>
                </button>
              ))}
            </div>
          ) : <Empty>Noch nichts abgelegt.</Empty>}
        </div>
        <div className="module">
          <h2>Häufigste Rechnungssteller</h2>
          {top.length ? top.map(([a, n]) => (
            <button key={a} className="balken-zeile" onClick={() => onNavigate('rechnungen', { aussteller: a })}>
              <Ava name={a} /><span><span className="ellipsis">{a}</span><span className="spur"><i style={{ width: `${(n / maxA) * 100}%` }} /></span></span><span className="muted">{n}</span>
            </button>
          )) : <Empty>–</Empty>}
        </div>
      </div>
      <div className="module">
        <h2>Zuletzt hinzugefügt</h2>
        {zuPruefen > 0 && <div style={{ marginBottom: '0.75rem' }}><RecCard level="neutral">{zuPruefen} {zuPruefen === 1 ? 'Rechnung wartet' : 'Rechnungen warten'} auf Prüfung. <button className="link" onClick={() => onNavigate('pruefen')}>Ansehen</button></RecCard></div>}
        <div className="zeilen">
          {s.neu.map((r) => (
            <button key={r.id} className="zeile" onClick={() => setOffen(r.id)}>
              <Ava name={r.aussteller} status={r.status} />
              <span className="zeile-text"><strong className="ellipsis">{r.aussteller || r.dateiname}{r.status === 'pruefen' && <span className="badge badge-warn">zu prüfen</span>}</strong><span className="small muted ellipsis">{r.dateiname}</span></span>
              <span className="zeile-datum">{fmtDatum(r.datum)}</span>
            </button>
          ))}
        </div>
      </div>
      {offen && <Detail id={offen} onClose={() => setOffen(null)} />}
    </>
  )
}
