// Run with: node --test src/utils/lampiranSort.test.js
// All fixtures below are TEST-ONLY data, not real permohonan records.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  SORT_ASC,
  SORT_DESC,
  ariaSortFor,
  filterLampiran,
  getDisplayedLampiran,
  nextSortDirection,
  sortLampiranByNama,
} from './lampiranSort.js'

const row = (id, namaLimbah, extra = {}) => ({
  id,
  namaLimbah,
  nomorAnalisa: `AN-${id}`,
  bobot: String(id * 10),
  nomorWadah: `W-${id}`,
  satuan: 'Kg',
  ...extra,
})
const ids = (rows) => rows.map((r) => r.id)
const names = (rows) => rows.map((r) => r.namaLimbah)
const noFilter = { namaLimbah: '', bobot: '', nomorAnalisa: '' }

test('default (null direction) preserves current order and returns a copy', () => {
  const src = [row(1, 'Zeta'), row(2, 'alfa'), row(3, 'Beta')]
  const out = sortLampiranByNama(src, null)
  assert.deepEqual(ids(out), [1, 2, 3])
  assert.notEqual(out, src)
  assert.deepEqual(ids(sortLampiranByNama(src, undefined)), [1, 2, 3])
  assert.deepEqual(ids(sortLampiranByNama(src, 'bogus')), [1, 2, 3])
})

test('ascending A-Z and descending Z-A, case-insensitive', () => {
  const src = [row(1, 'zeta'), row(2, 'Alfa'), row(3, 'beta'), row(4, 'ALFA2')]
  assert.deepEqual(names(sortLampiranByNama(src, SORT_ASC)), ['Alfa', 'ALFA2', 'beta', 'zeta'])
  assert.deepEqual(names(sortLampiranByNama(src, SORT_DESC)), ['zeta', 'beta', 'ALFA2', 'Alfa'])
})

test('mixed case ties are stable in both directions (original order kept)', () => {
  const src = [row(1, 'Asam'), row(2, 'asam'), row(3, 'Basa'), row(4, 'ASAM'), row(5, 'basa')]
  assert.deepEqual(ids(sortLampiranByNama(src, SORT_ASC)), [1, 2, 4, 3, 5])
  assert.deepEqual(ids(sortLampiranByNama(src, SORT_DESC)), [3, 5, 1, 2, 4])
})

test('empty / null / blank names are safe and always sorted last', () => {
  const src = [row(1, ''), row(2, 'Beta'), row(3, null), row(4, 'Alfa'), row(5, undefined), row(6, '   ')]
  assert.deepEqual(ids(sortLampiranByNama(src, SORT_ASC)), [4, 2, 1, 3, 5, 6])
  assert.deepEqual(ids(sortLampiranByNama(src, SORT_DESC)), [2, 4, 1, 3, 5, 6])
})

test('Indonesian locale compare is used (no throw on accents / non-ASCII)', () => {
  const src = [row(1, 'Étanol'), row(2, 'Eter'), row(3, 'Asam')]
  const out = names(sortLampiranByNama(src, SORT_ASC))
  assert.equal(out[0], 'Asam')
  assert.equal(out.length, 3)
})

test('source array and its rows are not mutated', () => {
  const src = [row(1, 'Zeta'), row(2, 'Alfa'), row(3, 'Beta')]
  const snapshot = JSON.parse(JSON.stringify(src))
  const refs = [...src]
  sortLampiranByNama(src, SORT_ASC)
  sortLampiranByNama(src, SORT_DESC)
  getDisplayedLampiran(src, { ...noFilter, namaLimbah: 'a' }, SORT_ASC)
  assert.deepEqual(src, snapshot)
  src.forEach((r, i) => assert.equal(r, refs[i]))
})

test('each row keeps its own fields paired after sorting', () => {
  const src = [row(1, 'Zeta', { satuan: 'L' }), row(2, 'Alfa', { bobot: '999' }), row(3, 'Beta')]
  const out = sortLampiranByNama(src, SORT_ASC)
  for (const r of out) {
    const original = src.find((s) => s.id === r.id)
    assert.equal(r, original)
    assert.deepEqual(r, original)
  }
  assert.equal(out[0].bobot, '999')
  assert.equal(out[2].satuan, 'L')
})

test('filter then sort; counts match the filtered set', () => {
  const src = [
    row(1, 'Pelarut Zat'),
    row(2, 'asam sulfat'),
    row(3, 'Pelarut Alfa'),
    row(4, 'Basa'),
    row(5, 'pelarut beta'),
  ]
  const f = { ...noFilter, namaLimbah: 'PELARUT' }
  assert.deepEqual(ids(getDisplayedLampiran(src, f, null)), [1, 3, 5])
  assert.deepEqual(ids(getDisplayedLampiran(src, f, SORT_ASC)), [3, 5, 1])
  assert.deepEqual(ids(getDisplayedLampiran(src, f, SORT_DESC)), [1, 5, 3])
  assert.equal(getDisplayedLampiran(src, f, SORT_ASC).length, 3)
  assert.equal(getDisplayedLampiran(src, { ...noFilter, namaLimbah: 'tidak ada' }, SORT_ASC).length, 0)
})

test('other filters (bobot, nomorAnalisa) behave as before and tolerate null fields', () => {
  const src = [row(1, 'A', { bobot: '150', nomorAnalisa: 'XY-1' }), row(2, 'B', { bobot: null, nomorAnalisa: null }), row(3, null)]
  assert.deepEqual(ids(filterLampiran(src, { ...noFilter, bobot: '15' })), [1])
  assert.deepEqual(ids(filterLampiran(src, { ...noFilter, nomorAnalisa: 'xy' })), [1])
  assert.deepEqual(ids(filterLampiran(src, { ...noFilter, namaLimbah: 'b' })), [2])
  assert.deepEqual(ids(filterLampiran(src, noFilter)), [1, 2, 3])
})

test('display numbering idx+1 is sequential in displayed order', () => {
  const src = [row(1, 'Zeta'), row(2, 'Alfa'), row(3, 'Beta')]
  const shown = getDisplayedLampiran(src, noFilter, SORT_ASC)
  const numbered = shown.map((item, idx) => ({ no: idx + 1, id: item.id }))
  assert.deepEqual(numbered, [{ no: 1, id: 2 }, { no: 2, id: 3 }, { no: 3, id: 1 }])
  // stored `no`-style fields on the source are untouched by sorting
  const withNo = src.map((r, i) => ({ ...r, no: i + 1 }))
  assert.deepEqual(withNo.map((r) => r.no), [1, 2, 3])
  assert.deepEqual(getDisplayedLampiran(withNo, noFilter, SORT_ASC).map((r) => r.no), [2, 3, 1])
})

test('non-array input is safe', () => {
  assert.deepEqual(sortLampiranByNama(undefined, SORT_ASC), [])
  assert.deepEqual(filterLampiran(null, noFilter), [])
  assert.deepEqual(getDisplayedLampiran(undefined, noFilter, SORT_DESC), [])
})

test('toggle cycle: default -> asc -> desc -> asc; aria-sort mapping', () => {
  let dir = null
  assert.equal(ariaSortFor(dir), 'none')
  dir = nextSortDirection(dir)
  assert.equal(dir, SORT_ASC)
  assert.equal(ariaSortFor(dir), 'ascending')
  dir = nextSortDirection(dir)
  assert.equal(dir, SORT_DESC)
  assert.equal(ariaSortFor(dir), 'descending')
  dir = nextSortDirection(dir)
  assert.equal(dir, SORT_ASC)
})
