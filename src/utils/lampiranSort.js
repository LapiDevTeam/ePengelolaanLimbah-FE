// Pure, UI-local helpers for the Lampiran table in DetailAjuan.
// Nothing here talks to the API or touches the source array: sorting is a
// display-only concern and never changes what is stored or printed elsewhere.

export const SORT_ASC = 'asc'
export const SORT_DESC = 'desc'

// Case-insensitive (sensitivity 'base'), Indonesian locale.
const collator = new Intl.Collator('id', { sensitivity: 'base' })

const normalizeName = (value) => (value == null ? '' : String(value).trim())

// Same filter semantics DetailAjuan always had, but tolerant of null/undefined fields.
export const filterLampiran = (rows, filter = {}) => {
  if (!Array.isArray(rows)) return []
  const nama = (filter.namaLimbah || '').toLowerCase()
  const bobot = filter.bobot || ''
  const analisa = (filter.nomorAnalisa || '').toLowerCase()

  return rows.filter((item) => (
    (nama === '' || String(item?.namaLimbah ?? '').toLowerCase().includes(nama)) &&
    (bobot === '' || (item?.bobot || '').toString().includes(bobot)) &&
    (analisa === '' || String(item?.nomorAnalisa || '').toLowerCase().includes(analisa))
  ))
}

// Returns a NEW array. direction null/undefined/unknown => original order kept.
// Ties (case-insensitive equal names) keep their original relative order in
// BOTH directions. Empty/blank names always go last so they never hide real names.
export const sortLampiranByNama = (rows, direction) => {
  if (!Array.isArray(rows)) return []
  if (direction !== SORT_ASC && direction !== SORT_DESC) return [...rows]

  const sign = direction === SORT_DESC ? -1 : 1
  return rows
    .map((row, index) => ({ row, index, name: normalizeName(row?.namaLimbah) }))
    .sort((a, b) => {
      const aEmpty = a.name === ''
      const bEmpty = b.name === ''
      if (aEmpty !== bEmpty) return aEmpty ? 1 : -1
      const cmp = aEmpty ? 0 : sign * collator.compare(a.name, b.name)
      return cmp !== 0 ? cmp : a.index - b.index
    })
    .map(({ row }) => row)
}

// Filter first, then sort. Display numbering is the caller's `idx + 1`.
export const getDisplayedLampiran = (rows, filter, direction) =>
  sortLampiranByNama(filterLampiran(rows, filter), direction)

// null (default order) -> asc (A-Z) -> desc (Z-A) -> asc ...
export const nextSortDirection = (current) => (current === SORT_ASC ? SORT_DESC : SORT_ASC)

// Value for the th aria-sort attribute.
export const ariaSortFor = (direction) => {
  if (direction === SORT_ASC) return 'ascending'
  if (direction === SORT_DESC) return 'descending'
  return 'none'
}
