import { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react'
import { lsGet } from './lsGet'
import { stampChanges } from './sync'
import { alleTexte, textSpeichern, loeschen } from './db'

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

  useEffect(() => { alleTexte().then(setTexte).catch(() => {}) }, [])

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

  const zuPruefen = useMemo(() => rechnungen.filter((r) => r.status === 'pruefen').length, [rechnungen])

  const value = {
    rechnungen, setRechnungen, regeln, setRegeln, settings: settingsRaw, setSettings,
    texte, merkeText, aendern, entfernen, zuPruefen,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useData = () => useContext(Ctx)
