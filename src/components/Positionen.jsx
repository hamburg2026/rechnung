import { Fragment, useEffect, useState } from 'react'
import { useData } from '../DataContext'
import { useAktionen } from '../aktionen'
import { positionsSumme, positionsPruefung } from '../erkennung'
import { RecCard, fmtBetrag, parseBetrag, betragText } from './ui'

const mengeText = (m) => (m == null ? '' : String(m).replace('.', ','))

// Einzelpositionen einer Rechnung anzeigen, erkennen und bearbeiten
export default function Positionen({ r }) {
  const { aendern } = useData()
  const { positionenErkennen } = useAktionen()
  const [bearbeiten, setBearbeiten] = useState(false)
  const [zeilen, setZeilen] = useState([])
  const [busy, setBusy] = useState(null)
  const [fehler, setFehler] = useState(null)
  useEffect(() => { if (!bearbeiten) setZeilen((r.positionen || []).map((p) => ({ text: p.text, menge: mengeText(p.menge), betrag: betragText(p.betrag), gruppe: p.gruppe }))) }, [r.positionen, bearbeiten])

  const pos = r.positionen || []
  const summe = positionsSumme(pos)
  const pruefung = positionsPruefung(pos, r.betrag)

  async function erkennen() {
    setBusy('Lese Rechnung …'); setFehler(null)
    try {
      const p = await positionenErkennen(r, setBusy)
      if (!p?.length) setFehler('Keine Positionen gefunden. Du kannst sie über „Bearbeiten“ von Hand eintragen.')
    } catch (e) { setFehler(e.message) } finally { setBusy(null) }
  }

  function speichern() {
    const neu = []
    for (const z of zeilen) {
      if (!z.text.trim() && !z.betrag.trim()) continue
      const b = parseBetrag(z.betrag.replace(/^-/, '')), neg = z.betrag.trim().startsWith('-')
      if (b == null || Number.isNaN(b)) return setFehler(`Ungültiger Preis bei „${z.text || '…'}“.`)
      const m = z.menge.trim() ? Number(z.menge.replace(',', '.')) : undefined
      neu.push({ text: z.text.trim() || 'Position', betrag: neg ? -b : b, ...(z.gruppe ? { gruppe: z.gruppe } : {}), ...(m && Number.isFinite(m) ? { menge: m, einzel: Math.round((Math.abs(b) / m) * 100) / 100 } : {}) })
    }
    aendern(r.id, { positionen: neu, positionenQuelle: 'manuell' })
    setFehler(null); setBearbeiten(false)
  }
  const setz = (i, k, v) => setZeilen((l) => l.map((z, j) => (j === i ? { ...z, [k]: v } : z)))

  return (
    <div className="positionen">
      <div className="positionen-kopf">
        <h3 className="subhead" style={{ margin: 0 }}>Positionen {pos.length > 0 && <span className="small muted">{pos.length}</span>}</h3>
        {!bearbeiten && <div className="btn-row">
          <button className="btn-secondary klein" onClick={erkennen} disabled={!!busy}>{pos.length ? '↻ Neu erkennen' : 'Positionen erkennen'}</button>
          <button className="btn-secondary klein" onClick={() => { setBearbeiten(true); if (!zeilen.length) setZeilen([{ text: '', menge: '', betrag: '' }]) }}>Bearbeiten</button>
          {pos.length > 0 && <button className="btn-ghost klein danger" onClick={() => { if (confirm('Alle Positionen dieser Rechnung entfernen?')) aendern(r.id, { positionen: [], positionenQuelle: 'entfernt' }) }}>Entfernen</button>}
        </div>}
      </div>
      {busy && <p className="small muted">⏳ {busy}</p>}
      {!bearbeiten && pos.length > 0 && (
        <table className="mini-table positionen-tabelle"><tbody>
          {pos.map((p, i) => (
            <Fragment key={i}>
              {p.gruppe && p.gruppe !== pos[i - 1]?.gruppe && <tr className="pos-gruppe"><td colSpan={2}>{p.gruppe}</td></tr>}
              <tr><td>{p.text}{p.menge != null && <div className="small muted">{mengeText(p.menge)} × {fmtBetrag(p.einzel)}{p.regulaer ? <span className="aktion"> Aktion statt {fmtBetrag(p.regulaer)}</span> : null}</div>}</td><td className="zahl">{fmtBetrag(p.betrag)}</td></tr>
            </Fragment>
          ))}
          <tr className="summe"><td>Summe Positionen</td><td className="zahl">{fmtBetrag(summe)}</td></tr>
        </tbody></table>
      )}
      {!bearbeiten && pruefung.status === 'abweichung' && (
        <p className="small" style={{ color: '#b45309' }}>Weicht um {fmtBetrag(pruefung.differenz)} vom Gesamtbetrag ({fmtBetrag(r.betrag)}) ab – evtl. wurde eine Zeile nicht oder falsch gelesen (oder Versand/Gutscheine stehen nicht als Position da).</p>
      )}
      {!bearbeiten && pruefung.status === 'netto' && (
        <p className="small muted">Die Positionen sind offenbar Nettopreise – der Gesamtbetrag ({fmtBetrag(r.betrag)}) enthält zusätzlich die MwSt.</p>
      )}
      {!bearbeiten && !pos.length && !busy && <p className="small muted">Noch keine Positionen. „Positionen erkennen“ liest Produkte und Preise je Zeile (z. B. bei Kassenbons). Für ganze Geschäfte unter „Rechnungssteller“ einschalten.</p>}
      {bearbeiten && (
        <>
          <div className="pos-edit">
            <div className="pos-edit-kopf"><span>Bezeichnung</span><span>Menge</span><span>Preis</span><span /></div>
            {zeilen.map((z, i) => (
              <div key={i} className="pos-edit-zeile">
                <input value={z.text} onChange={(e) => setz(i, 'text', e.target.value)} placeholder="Produkt" />
                <input value={z.menge} onChange={(e) => setz(i, 'menge', e.target.value)} inputMode="decimal" placeholder="–" />
                <input value={z.betrag} onChange={(e) => setz(i, 'betrag', e.target.value)} inputMode="decimal" placeholder="0,00" />
                <button className="btn-ghost" onClick={() => setZeilen((l) => l.filter((_, j) => j !== i))} aria-label="Zeile entfernen">✕</button>
              </div>
            ))}
          </div>
          <div className="btn-row" style={{ marginTop: '.5rem' }}>
            <button className="btn-secondary klein" onClick={() => setZeilen((l) => [...l, { text: '', menge: '', betrag: '' }])}>+ Zeile</button>
            <button className="klein" onClick={speichern}>Positionen speichern</button>
            <button className="btn-ghost klein" onClick={() => { setBearbeiten(false); setFehler(null) }}>Abbrechen</button>
          </div>
          <p className="field-hint">Rabatte mit Minus eintragen (z. B. -0,30). Von Hand bearbeitete Positionen werden beim erneuten Prüfen nicht überschrieben.</p>
        </>
      )}
      {fehler && <div style={{ marginTop: '.5rem' }}><RecCard level="neutral">{fehler}</RecCard></div>}
    </div>
  )
}
