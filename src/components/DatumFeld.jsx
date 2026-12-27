// Datumsfeld mit ✕ zum Leeren – auf dem iPad bietet das eingebaute Feld dafür keinen Knopf
export default function DatumFeld({ label, wert, onChange }) {
  return (
    <span className="datum-feld">
      <input type="date" value={wert} aria-label={label} onChange={(e) => onChange(e.target.value)} />
      <button type="button" onClick={() => onChange('')} disabled={!wert} aria-label={`${label} leeren`}>✕</button>
    </span>
  )
}
