import { useMemo, useRef, useState } from 'react'
import { useData, uid } from '../DataContext'
import { useAktionen } from '../aktionen'
import { Modal, Ava, RecCard, Empty, Field } from './ui'
import KategorieWahl from './KategorieWahl'
import { TagEingabe, TagChips, alleTags, tagsBereinigen } from './Tags'

const UNERLAUBT = /[\\/:*?"<>|]/

// Editor für eine Regel; optional mit dem Text einer Rechnung zum Anklicken
export function RegelEditor({ regel, text, eAussteller, vorschlagName, onClose, onGespeichert }) {
  const { regeln, setRegeln, rechnungen, tagsVon, setRechnungen } = useData()
  const mitPositionen = useMemo(() => (regel ? rechnungen.filter((r) => r.aussteller?.toLowerCase() === regel.name.toLowerCase() && r.positionen?.length).length : 0), [rechnungen, regel])
  const [entfernt, setEntfernt] = useState(null)
  function positionenEntfernen() {
    if (!confirm(`Die Einzelpositionen von ${mitPositionen} ${mitPositionen === 1 ? 'Rechnung' : 'Rechnungen'} von „${regel.name}“ entfernen? Die Rechnungen selbst bleiben erhalten.`)) return
    const n = regel.name.toLowerCase()
    setRechnungen((l) => l.map((r) => (r.aussteller?.toLowerCase() === n && r.positionen?.length ? { ...r, positionen: [], positionenQuelle: 'entfernt' } : r)))
    setEntfernt(mitPositionen)
  }
  const [name, setName] = useState(regel?.name || vorschlagName || '')
  const [begriffe, setBegriffe] = useState(regel?.suchbegriffe || [])
  const [tags, setTags] = useState(regel?.tags || [])
  const [positionen, setPositionen] = useState(!!regel?.positionen)
  const [kategorie, setKategorie] = useState(regel?.steuerkategorie || '')
  const [kommentar, setKommentar] = useState(regel?.kommentar || '')
  const tagVorschlaege = useMemo(() => alleTags(rechnungen, tagsVon, regeln).map((t) => t.name), [rechnungen, tagsVon, regeln])
  const [eingabe, setEingabe] = useState('')
  const [fehler, setFehler] = useState('')
  const eingabeRef = useRef(null)

  const zeilen = useMemo(() => [...new Set(String(text || '').split('\n').map((z) => z.trim()).filter((z) => z.length >= 3))].slice(0, 60), [text])
  const vorschlaege = useMemo(() => {
    const t = String(text || '')
    const ust = (t.match(/\bDE ?\d{9}\b/g) || []).map((x) => x.replace(' ', ''))
    const iban = t.match(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g) || []
    return [...new Set([...(eAussteller ? [eAussteller] : []), ...ust, ...iban])]
  }, [text, eAussteller])

  function dazu(b) {
    b = (b || '').trim()
    if (!b) return
    if (b.length < 3) { setFehler('Erkennungsmerkmale brauchen mindestens 3 Zeichen.'); return }
    setBegriffe((l) => (l.includes(b) ? l : [...l, b])); setEingabe(''); setFehler('')
  }

  function speichern() {
    const alle = eingabe.trim() ? [...new Set([...begriffe, eingabe.trim()])] : begriffe
    const n = name.trim()
    if (!n) return setFehler('Bitte einen Namen eingeben.')
    if (UNERLAUBT.test(n)) return setFehler('Im Namen sind \\ / : * ? " < > | nicht erlaubt.')
    if (regeln.some((r) => r.id !== regel?.id && r.name.toLowerCase() === n.toLowerCase())) return setFehler(`„${n}“ gibt es schon.`)
    if (alle.some((b) => b.length < 3)) return setFehler('Erkennungsmerkmale brauchen mindestens 3 Zeichen.')
    const neu = { ...(regel || {}), id: regel?.id || uid(), name: n, suchbegriffe: alle, tags: tagsBereinigen(tags), positionen, steuerkategorie: kategorie || undefined, kommentar: kommentar.trim() || undefined, auto: false }
    setRegeln((l) => (regel ? l.map((r) => (r.id === regel.id ? neu : r)) : [...l, neu]).sort((a, b) => a.name.localeCompare(b.name, 'de')))
    onGespeichert?.(neu, regel); onClose()
  }

  function loeschen() {
    if (!confirm(`Rechnungssteller „${regel.name}“ löschen? Bereits abgelegte Rechnungen bleiben unverändert.`)) return
    setRegeln((l) => l.filter((r) => r.id !== regel.id)); onClose()
  }

  return (
    <Modal titel={regel ? `„${regel.name}“ bearbeiten` : 'Neuer Rechnungssteller'} onClose={onClose} breit={!!text}>
      <div className={text ? 'editor-zweispaltig' : ''}>
        <div>
          <Field label="Name" hint="Wird als Rechnungssteller und im Dateinamen verwendet, z. B. „Telekom“">
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus={!name} />
          </Field>
          <div className="field" style={{ marginTop: '0.75rem' }}>
            <span className="field-label">Tags</span>
            <TagEingabe tags={tags} vorschlaege={tagVorschlaege} onChange={setTags} platzhalter="z. B. Telefon, Haus, Steuer" />
            <span className="field-hint">Gelten automatisch für alle Rechnungen dieses Rechnungsstellers. An der einzelnen Rechnung lassen sie sich ergänzen oder entfernen.</span>
          </div>
          <div className="field" style={{ marginTop: '0.9rem' }}>
            <span className="field-label">Steuerkategorie</span>
            <KategorieWahl wert={kategorie} onChange={setKategorie} />
          </div>
          <div className="field" style={{ marginTop: '0.9rem' }}>
            <span className="field-label">Kommentar</span>
            <input value={kommentar} onChange={(e) => setKommentar(e.target.value)} aria-label="Kommentar zum Rechnungssteller" />
            <span className="field-hint">Kategorie und Kommentar gelten für alle Rechnungen dieses Rechnungsstellers, auch für vorhandene. Ein Eintrag an der einzelnen Rechnung geht vor.</span>
          </div>
          <div className="field" style={{ marginTop: '0.9rem' }}>
            <span className="field-label">Erkennungsmerkmale</span>
            <div className="tags" onClick={() => eingabeRef.current?.focus()}>
              {begriffe.map((b, i) => (
                <span key={b} className="tag">{b}<button type="button" onClick={() => setBegriffe((l) => l.filter((_, j) => j !== i))} aria-label="Entfernen">✕</button></span>
              ))}
              <input ref={eingabeRef} value={eingabe} placeholder="Begriff eingeben, Enter" autoFocus={!!name}
                onChange={(e) => setEingabe(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); dazu(eingabe) }
                  else if (e.key === 'Backspace' && !eingabe && begriffe.length) setBegriffe((l) => l.slice(0, -1))
                }} />
            </div>
            {!begriffe.length && <span className="field-hint" style={{ color: '#b45309' }}>Ohne Erkennungsmerkmal wird dieser Rechnungssteller nicht automatisch erkannt.</span>}
            <span className="field-hint">Woran die App Rechnungen dieses Absenders erkennt (nicht sichtbar an den Rechnungen): Text, der nur auf seinen Rechnungen vorkommt – am besten Firmenname mit Rechtsform, USt-IdNr. oder IBAN. Nicht den eigenen Namen oder die eigene Adresse verwenden.</span>
          </div>
          <label className="check-row" style={{ marginTop: '0.9rem' }}>
            <input type="checkbox" checked={positionen} onChange={(e) => setPositionen(e.target.checked)} />
            <span><strong>Einzelpositionen erfassen</strong><br /><span className="small muted">Für Kassenbons und Einkäufe (z. B. Supermarkt, Drogerie, Baumarkt): Produkte und Preise je Zeile landen unter „Einkäufe“.</span></span>
          </label>
          {!positionen && mitPositionen > 0 && (
            <div className="banner" style={{ marginTop: '.5rem' }}>
              <span>{mitPositionen} {mitPositionen === 1 ? 'Rechnung' : 'Rechnungen'} von „{regel.name}“ {mitPositionen === 1 ? 'hat' : 'haben'} noch Einzelpositionen.</span>
              <button className="btn-secondary klein" type="button" onClick={positionenEntfernen}>Vorhandene Positionen entfernen</button>
            </div>
          )}
          {entfernt != null && <p className="small" style={{ color: '#15803d', marginTop: '.4rem' }}>✓ Positionen von {entfernt} {entfernt === 1 ? 'Rechnung' : 'Rechnungen'} entfernt.</p>}
          {fehler && <p className="form-error" style={{ marginTop: '0.5rem' }}>{fehler}</p>}
        </div>
        {text != null && (
          <div className="editor-text">
            <div className="field-label">Text der Rechnung – Zeile antippen übernimmt sie als Erkennungsmerkmal</div>
            {vorschlaege.length > 0 && <div className="vorschlaege">{vorschlaege.map((v) => <button key={v} type="button" className="vorschlag" onClick={() => dazu(v)}>+ {v}</button>)}</div>}
            <div className="textzeilen">
              {zeilen.length ? zeilen.map((z) => <div key={z} onClick={() => { setEingabe(z); eingabeRef.current?.focus() }} title={z}>{z}</div>) : <div className="muted">(kein Text erkannt)</div>}
            </div>
          </div>
        )}
      </div>
      <div className="btn-row" style={{ marginTop: '1rem' }}>
        <button onClick={speichern}>Speichern</button>
        <button className="btn-secondary" onClick={onClose}>Abbrechen</button>
        {regel && <button className="btn-ghost danger" style={{ marginLeft: 'auto' }} onClick={loeschen}>Löschen</button>}
      </div>
    </Modal>
  )
}

export function ErneutPruefenBanner({ text = 'Regeln geändert.' }) {
  const { zuPruefen } = useData()
  const { erneutPruefen } = useAktionen()
  const [status, setStatus] = useState(null)
  if (!zuPruefen && !status) return null
  return (
    <div className="banner">
      <span>{status || <>{text} <strong>{zuPruefen}</strong> {zuPruefen === 1 ? 'Rechnung liegt' : 'Rechnungen liegen'} in „Zu prüfen“.</>}</span>
      {zuPruefen > 0 && <button disabled={status?.startsWith('Prüfe')} onClick={async () => {
        const r = await erneutPruefen(setStatus)
        setStatus(`Fertig: ${r.sortiert} von ${r.geprueft} jetzt abgelegt.`)
      }}>↻ Erneut prüfen</button>}
    </div>
  )
}

export default function Rechnungssteller({ onNavigate }) {
  const { regeln, setRegeln, rechnungen } = useData()
  const [edit, setEdit] = useState(null)
  const [meldung, setMeldung] = useState(null)
  const [nachtrag, setNachtrag] = useState(null)
  const abbruch = useRef(false)
  const { positionenNachtragen } = useAktionen()
  const jsonRef = useRef(null)
  async function nachGespeichert(neu, alt) {
    if (!neu.positionen || alt?.positionen) return
    abbruch.current = false
    setNachtrag({ text: `${neu.name}: Positionen werden aus vorhandenen Rechnungen gelesen …` })
    const e = await positionenNachtragen(neu.name, (t) => setNachtrag({ text: `${neu.name}: Positionen lesen – ${t}` }), abbruch)
    setNachtrag({ fertig: true, text: e.geprueft ? `${neu.name}: bei ${e.mit} von ${e.geprueft} Rechnungen Positionen erkannt – zu sehen unter „Einkäufe“.` : `${neu.name}: Positionen werden ab jetzt bei neuen Rechnungen erfasst.` })
  }
  const anzahl = useMemo(() => rechnungen.reduce((m, r) => { if (r.aussteller && r.status === 'sortiert') m[r.aussteller] = (m[r.aussteller] || 0) + 1; return m }, {}), [rechnungen])

  async function macRegeln(f) {
    try {
      const d = JSON.parse(await f.text())
      const liste = Array.isArray(d) ? d : d.aussteller
      if (!Array.isArray(liste)) throw new Error('Keine Liste „aussteller“ in der Datei.')
      let neu = 0, ergaenzt = 0
      const out = regeln.map((r) => ({ ...r, suchbegriffe: [...r.suchbegriffe] }))
      for (const a of liste) {
        const name = String(a.name || '').trim(); const sb = (a.suchbegriffe || []).map((x) => String(x).trim()).filter((x) => x.length >= 3)
        if (!name || !sb.length || /[\\/:*?"<>|]/.test(name)) continue
        const da = out.find((r) => r.name.toLowerCase() === name.toLowerCase())
        if (da) { const vor = da.suchbegriffe.length; da.suchbegriffe = [...new Set([...da.suchbegriffe, ...sb])]; if (da.suchbegriffe.length > vor) ergaenzt++ }
        else { out.push({ id: uid(), name, suchbegriffe: sb }); neu++ }
      }
      setRegeln(out.sort((a, b) => a.name.localeCompare(b.name, 'de')))
      setMeldung({ level: 'good', text: `Übernommen: ${neu} neue Rechnungssteller, ${ergaenzt} ergänzt.` })
    } catch (e) { setMeldung({ level: 'neutral', text: `regeln.json konnte nicht gelesen werden: ${e.message}` }) }
  }

  return (
    <>
      <ErneutPruefenBanner text="Nach dem Ergänzen von Regeln erneut prüfen lassen." />
      {nachtrag && (
        <div className="banner banner-info">
          <span>{!nachtrag.fertig && '⏳ '}{nachtrag.text}</span>
          {nachtrag.fertig ? <button className="btn-secondary" onClick={() => setNachtrag(null)}>OK</button> : <button className="btn-secondary" onClick={() => { abbruch.current = true }}>Abbrechen</button>}
        </div>
      )}
      <div className="module">
        <div className="module-head">
          <h2>Rechnungssteller</h2>
          <div className="btn-row">
            <button className="btn-secondary" onClick={() => jsonRef.current?.click()}>regeln.json vom Mac übernehmen</button>
            <button onClick={() => setEdit({})}>+ Neu</button>
          </div>
          <input ref={jsonRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) macRegeln(f) }} />
        </div>
        <p className="small muted">Eine Rechnung wird einem Rechnungssteller zugeordnet, wenn genau einer passt – also eines seiner Erkennungsmerkmale im Text vorkommt. Seine Tags erben alle seine Rechnungen. Trägst du bei einer Rechnung einen Rechnungssteller von Hand ein, landet er automatisch hier (mit Erkennungsmerkmalen aus der Rechnung) und wird beim iCloud-Abgleich mitgesichert.</p>
        {meldung && <div style={{ margin: '0.5rem 0 1rem' }}><RecCard level={meldung.level}>{meldung.text}</RecCard></div>}
        {regeln.length ? (
          <div className="regel-raster">
            {regeln.map((r) => (
              <div key={r.id} className="regel-karte" onClick={() => setEdit({ regel: r })} role="button">
                <Ava name={r.name} />
                <div style={{ minWidth: 0 }}>
                  <strong>{r.name}</strong>
                  {r.auto && <span className="badge badge-info" title="Aus einer manuellen Zuordnung oder einem Ordnernamen übernommen">automatisch</span>}
                  {r.positionen && <span className="badge badge-info" title="Einzelpositionen werden erfasst">🛒 Positionen</span>}
                  {!r.suchbegriffe.length && <span className="badge badge-warn" title="Wird nicht automatisch erkannt">ohne Erkennungsmerkmal</span>}
                  <div className="small muted">{anzahl[r.name] || 0} {(anzahl[r.name] || 0) === 1 ? 'Rechnung' : 'Rechnungen'}
                    {anzahl[r.name] ? <> · <button className="link" onClick={(e) => { e.stopPropagation(); onNavigate('rechnungen', { aussteller: r.name }) }}>ansehen</button></> : null}</div>
                  <TagChips tags={r.tags} klein />
                  {r.suchbegriffe.length > 0 && <div className="erkennung small muted" title={r.suchbegriffe.join(' · ')}>Erkennung: {r.suchbegriffe.join(' · ')}</div>}
                </div>
              </div>
            ))}
          </div>
        ) : <Empty>Noch keine Rechnungssteller angelegt. Lege einen an, übernimm die regeln.json vom Mac – oder öffne eine Rechnung in „Zu prüfen“ und lege ihn direkt aus dem Text an.</Empty>}
      </div>
      {edit && <RegelEditor regel={edit.regel} onClose={() => setEdit(null)} onGespeichert={nachGespeichert} />}
    </>
  )
}
