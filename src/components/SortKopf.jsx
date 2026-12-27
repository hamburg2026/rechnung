import { naechste } from '../sortieren'

export default function SortKopf({ spalte, sort, onSort, children, ...rest }) {
  const an = sort?.spalte === spalte
  return (
    <th {...rest} aria-sort={an ? (sort.auf ? 'ascending' : 'descending') : undefined}>
      {onSort ? <button type="button" className="sort-kopf" onClick={() => onSort(naechste(sort, spalte))}>{children}{an ? (sort.auf ? ' ▲' : ' ▼') : ''}</button> : children}
    </th>
  )
}
