import { useMemo, useState } from 'react'
import { useData } from '../DataContext'
import { syncStatus } from './Sync'
import { Stat, Ava, Empty, RecCard, fmtDatum, fmtBetrag, useTop5, hatTag, TagFilter, TagTabelle, summenJeTag, seitenText } from './ui'
import { alleTags, TagChips } from './Tags'
import Detail from './Detail'

export default function Uebersicht({ onNavigate }) {
  const { rechnungen, tagsVon, kategorieVon, kommentarVon, seitenVon } = useData()
  const [wahl, setWahl] = useState([])
  const tags = useMemo(() => alleTags(rechnungen, tagsVon), [rechnungen, tagsVon])
  const gefiltert = useMemo(() => rechnungen.filter((r) => hatTag(tagsVon(r), wahl)), [rechnungen, wahl, tagsVon])
  const zuPruefen = gefiltert.filter((r) => r.status === 'pruefen').length
  const tag = wahl.length === 1 ? wahl[0] : undefined
  const [offen, setOffen] = useState(null)

  const s = useMemo(() => {
    const sortiert = gefiltert.filter((r) => r.status === 'sortiert')
    const jahre = {}, aus = {}
    for (const r of sortiert) { jahre[r.datum.slice(0, 4)] = (jahre[r.datum.slice(0, 4)] || 0) + 1; aus[r.aussteller] = (aus[r.aussteller] || 0) + 1 }
    return {
      sortiert: sortiert.length,
      jahre: Object.entries(jahre).sort((a, b) => a[0].localeCompare(b[0])).slice(-8),
      aussteller: Object.entries(aus).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de')),
      neu: [...gefiltert].sort((a, b) => (b.hinzugefuegt || 0) - (a.hinzugefuegt || 0)).slice(0, 50),
      jeTag: summenJeTag(sortiert, tagsVon),
      jahr: String(new Date().getFullYear()),
      summeJahr: sortiert.filter((r) => r.datum.startsWith(String(new Date().getFullYear()))).reduce((x, r) => x + (r.betrag || 0), 0),
    }
  }, [gefiltert, tagsVon])
  const maxJ = Math.max(1, ...s.jahre.map((j) => j[1]))
  const [top, mehrA] = useTop5(s.aussteller), maxA = Math.max(1, ...s.aussteller.map((a) => a[1]))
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
      <div className="kompakt">
      <TagFilter tags={tags} wahl={wahl} onChange={setWahl} />
      <div className="dashboard-grid">
        <Stat label="Rechnungen abgelegt" value={s.sortiert} onClick={() => onNavigate('rechnungen', { tag })} />
        <Stat label="Rechnungssteller" value={s.aussteller.length} onClick={() => onNavigate('regeln')} />
        <Stat label="Zu prüfen" value={zuPruefen} accent={zuPruefen ? '#b45309' : undefined} onClick={() => onNavigate('pruefen')} />
        <Stat label={`Summe ${s.jahr}`} value={fmtBetrag(s.summeJahr)} sub="zur Auswertung" onClick={() => onNavigate('auswertung')} />
      </div>
      <div className="dash-grid">
        <div className="module">
          <h2>Rechnungen je Jahr</h2>
          {s.jahre.length ? (
            <div className="saeulen">
              {s.jahre.map(([j, n]) => (
                <button key={j} className="saeule" onClick={() => onNavigate('rechnungen', { jahr: j, tag })}>
                  <b>{n}</b><i style={{ height: `${Math.max(4, (n / maxJ) * 60)}px` }} /><small>{j}</small>
                </button>
              ))}
            </div>
          ) : <Empty>Noch nichts abgelegt.</Empty>}
        </div>
        <div className="module">
          <h2>Häufigste Rechnungssteller</h2>
          {top.length ? top.map(([a, n]) => (
            <button key={a} className="balken-zeile" onClick={() => onNavigate('rechnungen', { aussteller: a, tag })}>
              <Ava name={a} /><span><span className="ellipsis">{a}</span><span className="spur"><i style={{ width: `${(n / maxA) * 100}%` }} /></span></span><span className="muted">{n}</span>
            </button>
          )) : <Empty>–</Empty>}
          {mehrA}
        </div>
      </div>
      {s.jeTag.length > 0 && (
        <div className="module">
          <h2>Je Hashtag</h2>
          <TagTabelle zeilen={s.jeTag} onWahl={(t) => onNavigate('rechnungen', { tag: t })} />
        </div>
      )}
      <div className="module">
        <h2>Zuletzt hinzugefügt</h2>
        {zuPruefen > 0 && <div style={{ marginBottom: '0.75rem' }}><RecCard level="neutral">{zuPruefen} {zuPruefen === 1 ? 'Rechnung wartet' : 'Rechnungen warten'} auf Prüfung. <button className="link" onClick={() => onNavigate('pruefen')}>Ansehen</button></RecCard></div>}
        <div className="zeilen">
          {s.neu.map((r) => {
            const tags = tagsVon(r), kategorie = kategorieVon(r), kommentar = kommentarVon(r)
            return (
              <button key={r.id} className="zeile" onClick={() => setOffen(r.id)}>
                <Ava name={r.aussteller} status={r.status} />
                <span className="zeile-kompakt">
                  <strong className="ellipsis">{r.aussteller || r.dateiname}</strong>
                  {r.status === 'pruefen' && <span className="badge badge-warn">zu prüfen</span>}
                  {kategorie && <span className="kategorie-chip">{kategorie}</span>}
                  <TagChips tags={tags} klein />
                  {kommentar && <span className="small muted ellipsis zeile-kommentar" title={kommentar}>{kommentar}</span>}
                </span>
                <span className="zeile-datum">{fmtDatum(r.datum)}<span className="small muted">{seitenText(seitenVon(r))}</span></span>
              </button>
            )
          })}
        </div>
      </div>
      </div>
      {offen && <Detail id={offen} onClose={() => setOffen(null)} />}
    </>
  )
}
