import { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react'
import { lsGet } from './lsGet'
import { stampChanges } from './sync'
import { alleTexte, textSpeichern, loeschen } from './db'
import { useSeitenzahlen } from './seitenzahl'
import { kategorieMit, kommentarMit } from './vorgaben'
import { suchbegriffeVorschlagen, autoRegelId, findeAussteller, findePositionen, POS_REGELSTAND } from './erkennung'

const Ctx = createContext(null)

export function touch() { localStorage.setItem('localModifiedAt', JSON.stringify(Date.now())) }

// Liste mit Änderungsstempeln und Löschvermerken für den Abgleich zwischen Geräten (wie Energie-App).
function useCollection(key) {
  const [value, setValue] = useState(() => lsGet(key, []))
  const set = useCallback((next) => {
    setValue((prev) => {
      const v = typeof next === 'function' ? next(prev) : next
      const { stamped, removed, changed } = stampChanges(prev, v)
      if (!changed) return prev
      localStorage.setItem(key, JSON.stringify(stamped))
      if (removed.length) {
        const now = Date.now()
        const ts = lsGet('tombstones', [])
        localStorage.setItem('tombstones', JSON.stringify([...ts, ...removed.map((id) => ({ coll: key, id, at: now }))]))
      }
      touch()
      return stamped
    })
  }, [key])
  return [value, set]
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2))

export function DataProvider({ children }) {
  const [rechnungen, setRechnungen] = useCollection('rechnungen')
  const [regeln, setRegeln] = useCollection('regeln')
  const [settingsRaw, setSettingsRaw] = useState(() => lsGet('settings', {}))
  const [texte, setTexte] = useState(() => new Map())
  const [texteGeladen, setTexteGeladen] = useState(false)

  const seitenVon = useSeitenzahlen(rechnungen)

  useEffect(() => { alleTexte().then(setTexte).catch(() => {}).finally(() => setTexteGeladen(true)) }, [])

  // nurLokal: z. B. Gerätename – wird nicht abgeglichen und zählt nicht als Änderung
  const setSettings = useCallback((s, { nurLokal = false } = {}) => {
    const v = nurLokal ? { ...s } : { ...s, updatedAt: Date.now() }
    localStorage.setItem('settings', JSON.stringify(v)); setSettingsRaw(v)
    if (!nurLokal) touch()
  }, [])

  const merkeText = useCallback(async (id, text) => {
    await textSpeichern(id, text)
    setTexte((m) => new Map(m).set(id, text))
  }, [])

  const aendern = useCallback((id, patch) => setRechnungen((l) => l.map((r) => (r.id === id ? { ...r, ...patch } : r))), [setRechnungen])

  const entfernen = useCallback(async (ids) => {
    const weg = new Set(ids)
    setRechnungen((l) => l.filter((r) => !weg.has(r.id)))
    await loeschen(ids)
    setTexte((m) => { const n = new Map(m); ids.forEach((id) => n.delete(id)); return n })
  }, [setRechnungen])

  // Von Hand vergebenen Rechnungssteller in die Liste übernehmen bzw. dessen Suchbegriffe ergänzen,
  // damit künftige Rechnungen automatisch erkannt werden. Die Liste wird mit abgeglichen.
  const ausstellerLernen = useCallback((name, text) => {
    name = String(name || '').trim()
    if (!name) return null
    const l = lsGet('regeln', [])
    const vorhanden = l.find((r) => r.name.toLowerCase() === name.toLowerCase())
    const vorschlag = suchbegriffeVorschlagen(name, [text || ''])
    if (!vorhanden) {
      setRegeln([...l, { id: autoRegelId(name), name, suchbegriffe: vorschlag, auto: true }].sort((a, b) => a.name.localeCompare(b.name, 'de')))
      return { neu: true, suchbegriffe: vorschlag }
    }
    if (findeAussteller(text || '', [vorhanden]).aussteller) return null // erkennt die Rechnung schon
    const dazu = vorschlag.filter((b) => !vorhanden.suchbegriffe.some((x) => x.toLowerCase() === b.toLowerCase()))
    if (!dazu.length) return null
    setRegeln(l.map((r) => (r.id === vorhanden.id ? { ...r, suchbegriffe: [...r.suchbegriffe, ...dazu] } : r)))
    return { neu: false, suchbegriffe: dazu }
  }, [setRegeln])

  // Rechnungssteller, die an Rechnungen stehen (z. B. aus Ordnern der Mac-Ablage oder von anderen Geräten),
  // aber in der Liste fehlen, einmalig nachtragen – mit Suchbegriffen aus ihren Rechnungen.
  useEffect(() => {
    if (!texteGeladen) return
    const bekannt = new Set(regeln.map((r) => r.name.toLowerCase()))
    const fehlend = new Map()
    for (const r of rechnungen) {
      if (r.status !== 'sortiert' || !r.aussteller || bekannt.has(r.aussteller.toLowerCase())) continue
      const k = r.aussteller.toLowerCase()
      if (!fehlend.has(k)) fehlend.set(k, { name: r.aussteller, texte: [] })
      fehlend.get(k).texte.push(texte.get(r.id) || '')
    }
    if (!fehlend.size) return
    const neu = [...fehlend.values()].map((f) => ({ id: autoRegelId(f.name), name: f.name, suchbegriffe: suchbegriffeVorschlagen(f.name, f.texte), auto: true }))
    setRegeln((l) => {
      const da = new Set(l.map((r) => r.name.toLowerCase()))
      const add = neu.filter((n) => !da.has(n.name.toLowerCase()))
      return add.length ? [...l, ...add].sort((a, b) => a.name.localeCompare(b.name, 'de')) : l
    })
  }, [rechnungen, regeln, texte, texteGeladen, setRegeln])

  // Effektive Tags einer Rechnung (geerbt vom Rechnungssteller + eigene)
  const regelTags = useMemo(() => new Map(regeln.map((r) => [r.name.toLowerCase(), r.tags || []])), [regeln])
  const tagsDesAusstellers = useCallback((name) => (name ? regelTags.get(name.toLowerCase()) || [] : []), [regelTags])
  const tagsVon = useCallback((r) => {
    const geerbt = tagsDesAusstellers(r.aussteller)
    if (!geerbt.length) return r.tags || []
    const aus = new Set((r.tagsAus || []).map((t) => t.toLowerCase()))
    const out = [...geerbt.filter((t) => !aus.has(t.toLowerCase()))]
    for (const t of r.tags || []) if (!out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t)
    return out
  }, [tagsDesAusstellers])

  const regelVon = useCallback((name) => (name ? regeln.find((x) => x.name.toLowerCase() === name.toLowerCase()) : undefined), [regeln])
  const kategorieVon = useCallback((r) => kategorieMit(r, regelVon(r.aussteller)), [regelVon])
  const kommentarVon = useCallback((r) => kommentarMit(r, regelVon(r.aussteller)), [regelVon])

  // Positionen, die mit älteren Regeln aus dem Text gelesen wurden, mit den aktuellen Regeln neu auswerten
  // (nur aus dem gespeicherten Text, keine Texterkennung; von Hand bearbeitete bleiben unverändert)
  useEffect(() => {
    if (!texteGeladen) return
    const veraltet = rechnungen.filter((r) => r.positionenQuelle === 'Text' && (r.positionenStand || 1) < POS_REGELSTAND && texte.get(r.id))
    if (!veraltet.length) return
    const neu = new Map(veraltet.map((r) => [r.id, findePositionen(texte.get(r.id))]))
    setRechnungen((l) => l.map((r) => (neu.has(r.id) ? { ...r, positionen: neu.get(r.id), positionenStand: POS_REGELSTAND } : r)))
  }, [rechnungen, texte, texteGeladen, setRechnungen])

  const zuPruefen = useMemo(() => rechnungen.filter((r) => r.status === 'pruefen').length, [rechnungen])

  const value = {
    rechnungen, setRechnungen, regeln, setRegeln, settings: settingsRaw, setSettings,
    texte, merkeText, aendern, entfernen, zuPruefen, ausstellerLernen, tagsVon, tagsDesAusstellers, regelVon, kategorieVon, kommentarVon, seitenVon,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useData = () => useContext(Ctx)
