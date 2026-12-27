import { useMemo, useState } from 'react'
import { produktSchluessel } from '../erkennung'
import { Empty, Field, fmtBetrag, fmtDatum, useTop5 } from './ui'

const menge = (n) => String(Math.round(n * 1000) / 1000).replace('.', ',')

function summen(positionen, schluessel, name) {
  const m = new Map()
  for (const p of positionen) {
    const k = schluessel(p)
    if (!k) continue
    const e = m.get(k) || { key: k, name: name(p), menge: 0, summe: 0 }
    e.menge += p.menge ?? 1; e.summe += p.betrag
    m.set(k, e)
  }
  return [...m.values()].sort((a, b) => b.summe - a.summe)
}

function Tabelle({ titel, zeilen, onWahl }) {
  const [sichtbar, mehr] = useTop5(zeilen)
  return (
    <>
      <table className="auswertung-tabelle">
        <thead><tr><th>{titel}</th><th className="zahl">Menge</th><th className="zahl">Summe</th></tr></thead>
        <tbody>{sichtbar.map((z) => (
          <tr key={z.key} className="klickbar" onClick={() => onWahl(z.name)}><td>{z.name}</td><td className="zahl">{menge(z.menge)}</td><td className="zahl"><strong>{fmtBetrag(z.summe)}</strong></td></tr>
        ))}</tbody>
      </table>
      {mehr}
    </>
  )
}

// Zeitliche Entwicklung der erfassten Produkte und Produktgruppen; perioden = Balken der Auswertung
export default function ProdukteVerlauf({ rechnungen, perioden, onBeleg }) {
  const [gruppe, setGruppe] = useState('')
  const [suche, setSuche] = useState('')
  const [balken, setBalken] = useState(null)
  const alle = useMemo(() => rechnungen.flatMap((r) => (r.positionen || []).map((p, i) => ({ ...p, datum: r.datum, aussteller: r.aussteller, rid: r.id, i }))), [rechnungen])
  const gruppen = useMemo(() => [...new Set(alle.map((p) => p.gruppe).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')), [alle])
  const q = suche.trim().toLowerCase()
  const g = gruppen.includes(gruppe) ? gruppe : ''
  const auswahl = alle.filter((p) => (!g || p.gruppe === g) && (!q || p.text.toLowerCase().includes(q)))
  const werte = perioden.map((x) => ({ ...x, v: auswahl.filter((p) => p.datum.startsWith(x.id)).reduce((s, p) => s + p.betrag, 0) }))
  const max = Math.max(1, ...werte.map((x) => x.v))
  const gewaehlt = werte.find((x) => x.id === balken)
  const kaeufe = gewaehlt ? auswahl.filter((p) => p.datum.startsWith(gewaehlt.id)).sort((a, b) => b.datum.localeCompare(a.datum)) : []
  const [sichtbar, mehr] = useTop5(kaeufe, 10)
  if (!alle.length) return null

  return (
    <div className="module">
      <h2>Produkte im Zeitverlauf</h2>
      <div className="filterzeile">
        {gruppen.length > 0 && <Field label="Produktgruppe"><select value={g} onChange={(e) => setGruppe(e.target.value)}><option value="">Alle</option>{gruppen.map((x) => <option key={x}>{x}</option>)}</select></Field>}
        <Field label="Produkt"><input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="z. B. Milch" /></Field>
      </div>
      <p className="small muted">{auswahl.length} Positionen · {fmtBetrag(auswahl.reduce((s, p) => s + p.betrag, 0))}{q || g ? ` · Menge ${menge(auswahl.reduce((s, p) => s + (p.menge ?? 1), 0))}` : ''}</p>
      {auswahl.length ? (
        <div className={`saeulen${werte.length > 12 ? ' lang' : ''}`}>
          {werte.map((x) => (
            <button key={x.id} className={`saeule${x.id === balken ? ' an' : ''}`} aria-pressed={x.id === balken} title={`${x.titel}: ${fmtBetrag(x.v)}`} onClick={() => setBalken(x.id === balken ? null : x.id)}>
              <b style={{ fontSize: '.68rem' }}>{x.v ? Math.round(x.v).toLocaleString('de-DE') : ''}</b>
              <i style={{ height: `${Math.max(x.v ? 4 : 0, (x.v / max) * 60)}px` }} /><small>{x.k}</small>
            </button>
          ))}
        </div>
      ) : <Empty>Keine Positionen für diese Auswahl.</Empty>}
      {gewaehlt && (
        <>
          <h3 className="subhead">Käufe {gewaehlt.titel} ({kaeufe.length})</h3>
          <div className="zeilen">
            {sichtbar.map((p) => (
              <button key={`${p.rid}-${p.i}`} className="zeile zweispaltig" onClick={() => onBeleg(p.rid)}>
                <span className="zeile-text"><strong className="ellipsis">{p.text}</strong><span className="small muted ellipsis">{fmtDatum(p.datum)} · {p.aussteller}</span></span>
                <span className="zeile-betrag">{fmtBetrag(p.betrag)}</span>
              </button>
            ))}
          </div>
          {mehr}
        </>
      )}
      {!g && gruppen.length > 0 && <Tabelle titel="Produktgruppe" zeilen={summen(auswahl, (p) => p.gruppe, (p) => p.gruppe)} onWahl={setGruppe} />}
      <Tabelle titel="Produkt" zeilen={summen(auswahl, (p) => produktSchluessel(p.text), (p) => p.text)} onWahl={setSuche} />
    </div>
  )
}
