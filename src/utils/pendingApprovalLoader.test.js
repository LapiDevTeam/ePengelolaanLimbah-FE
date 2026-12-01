// Run with: node --test src/utils/pendingApprovalLoader.test.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  BAP_PENDING_GROUPS,
  STATUS,
  countSignableRows,
  createPendingApprovalLoader,
} from './pendingApprovalLoader.js'

const rows = (signable, other = 2) => [
  ...Array.from({ length: signable }, () => ({ can_sign: true })),
  ...Array.from({ length: other }, () => ({ can_sign: false })),
  { can_sign: 'true' }, // only strict true counts
]
const ok = (signable) => ({ data: { success: true, data: rows(signable) } })
const failResp = { data: { success: false, message: 'boom', data: [] } } // what api.getBeritaAcara returns on HTTP error

// Controllable fake API: every call returns a promise the test resolves manually.
const makeApi = () => {
  const calls = []
  const fetchGroup = (group) =>
    new Promise((resolve, reject) => {
      calls.push({ group, resolve, reject })
    })
  const pending = (group) => calls.filter((c) => c.group === group && !c.done)
  const settle = (group, value, { reject } = {}) => {
    const call = pending(group)[0]
    assert.ok(call, `no pending call for ${group}`)
    call.done = true
    reject ? call.reject(value) : call.resolve(value)
    return flush()
  }
  return { calls, fetchGroup, settle, pending }
}
const flush = () => new Promise((r) => setTimeout(r, 0))

const setup = () => {
  const api = makeApi()
  const snaps = []
  const loader = createPendingApprovalLoader({
    fetchGroup: api.fetchGroup,
    onChange: (s) => snaps.push(s),
    onError: () => {},
  })
  const last = () => snaps[snaps.length - 1]
  return { api, loader, snaps, last }
}

test('countSignableRows: counts only can_sign === true; failure is an error, not zero', () => {
  assert.equal(countSignableRows(ok(3)), 3)
  assert.equal(countSignableRows({ data: { success: true, data: null } }), 0)
  assert.throws(() => countSignableRows(failResp), /boom/)
  assert.throws(() => countSignableRows(undefined))
  assert.throws(() => countSignableRows({ data: { success: true, data: {} } }))
})

test('delayed group: fast groups publish immediately without waiting for the slow one', async () => {
  const { api, loader, last } = setup()
  loader.sync({ identity: 'APJ7', active: true })
  assert.equal(last().isLoading, true)
  assert.equal(last().isSettledOk, false)

  await api.settle('limbah-b3', ok(2))
  assert.equal(last().counts['limbah-b3'], 2)
  assert.equal(last().groups['limbah-b3'].status, STATUS.SUCCESS)
  assert.equal(last().groups['recall'].status, STATUS.LOADING)
  assert.equal(last().total, 2)
  assert.equal(last().isLoading, true) // recall + precursor still pending

  await api.settle('recall-precursor', ok(1))
  assert.equal(last().total, 3)
  assert.equal(last().groups.recall.status, STATUS.LOADING)

  await api.settle('recall', ok(0))
  assert.equal(last().isLoading, false)
  assert.equal(last().isSettledOk, true)
  assert.equal(last().total, 3)
})

test('failed vs zero: HTTP failure is error state, successful empty fetch is a true zero', async () => {
  const { api, loader, last } = setup()
  loader.sync({ identity: 'APJ7', active: true })
  await api.settle('limbah-b3', failResp) // swallowed-error shape from api.js
  await api.settle('recall', ok(0))
  await api.settle('recall-precursor', new Error('network'), { reject: true })

  assert.equal(last().groups['limbah-b3'].status, STATUS.ERROR)
  assert.equal(last().groups['recall-precursor'].status, STATUS.ERROR)
  assert.equal(last().groups['recall'].status, STATUS.SUCCESS)
  assert.equal(last().hasError, true)
  assert.equal(last().isSettledOk, false) // zero total but NOT a real zero

  // genuine zero everywhere
  const z = setup()
  z.loader.sync({ identity: 'U', active: true })
  for (const g of BAP_PENDING_GROUPS) await z.api.settle(g, ok(0))
  assert.equal(z.last().total, 0)
  assert.equal(z.last().hasError, false)
  assert.equal(z.last().isSettledOk, true)
})

test('partial success: counts of good groups survive a failing group; retryFailed only re-requests failed ones', async () => {
  const { api, loader, last } = setup()
  loader.sync({ identity: 'APJ7', active: true })
  await api.settle('limbah-b3', ok(4))
  await api.settle('recall', failResp)
  await api.settle('recall-precursor', ok(1))

  assert.equal(last().total, 5)
  assert.equal(last().isPartial, true)
  assert.equal(last().groups.recall.status, STATUS.ERROR)

  const before = api.calls.length
  loader.retryFailed()
  assert.equal(api.calls.length, before + 1)
  assert.equal(api.calls[before].group, 'recall')
  assert.equal(last().groups.recall.status, STATUS.LOADING)
  assert.equal(last().total, 5) // others untouched while retrying

  await api.settle('recall', ok(3))
  assert.equal(last().total, 8)
  assert.equal(last().hasError, false)
  assert.equal(last().isPartial, false)
  assert.equal(last().isSettledOk, true)
})

test('retry does not duplicate in-flight requests and is a no-op when nothing failed', async () => {
  const { api, loader } = setup()
  loader.sync({ identity: 'APJ7', active: true })
  assert.equal(api.calls.length, 3)
  loader.retryFailed() // nothing failed
  loader.refresh() // everything in flight
  loader.refresh()
  assert.equal(api.calls.length, 3)
})

test('refresh on return to dashboard: refetches, keeps old counts visible, ignores repeated sync', async () => {
  const { api, loader, last } = setup()
  loader.sync({ identity: 'APJ7', active: true })
  for (const g of BAP_PENDING_GROUPS) await api.settle(g, ok(1))
  assert.equal(last().total, 3)
  assert.equal(api.calls.length, 3)

  loader.sync({ identity: 'APJ7', active: true }) // re-render, same state -> no fetch
  assert.equal(api.calls.length, 3)

  loader.sync({ identity: 'APJ7', active: false }) // navigate away -> no fetch
  assert.equal(api.calls.length, 3)

  loader.sync({ identity: 'APJ7', active: true }) // back on dashboard -> refetch
  assert.equal(api.calls.length, 6)
  assert.equal(last().total, 3) // stale-while-revalidate, no flash to zero
  assert.equal(last().isLoading, true)

  await api.settle('limbah-b3', ok(5))
  assert.equal(last().counts['limbah-b3'], 5)
  assert.equal(last().total, 7)

  // a failed refresh keeps the last known good count and flags error
  await api.settle('recall', failResp)
  assert.equal(last().groups.recall.status, STATUS.ERROR)
  assert.equal(last().counts.recall, 1)
})

test('identity: no fetch until identity is ready; change/ready triggers fresh load; old identity responses are discarded', async () => {
  const { api, loader, last } = setup()
  loader.sync({ identity: null, active: true })
  assert.equal(api.calls.length, 0)
  assert.equal(loader.getSnapshot().isLoading, false)
  assert.equal(loader.getSnapshot().groups['limbah-b3'].status, STATUS.IDLE)

  loader.sync({ identity: 'USER_A', active: true })
  assert.equal(api.calls.length, 3)
  const oldA = api.calls.slice(0, 3)

  // identity changes while A's requests are still in flight
  loader.sync({ identity: 'USER_B', active: true })
  assert.equal(api.calls.length, 6)
  assert.equal(last().total, 0)

  // A's late responses must not leak into B's state
  oldA.forEach((c) => {
    c.done = true
    c.resolve(ok(9))
  })
  await flush()
  assert.equal(last().total, 0)
  assert.equal(last().groups['limbah-b3'].status, STATUS.LOADING)

  await api.settle('limbah-b3', ok(2))
  assert.equal(last().total, 2)

  // logout drops data
  loader.sync({ identity: null, active: true })
  assert.equal(last().total, 0)
  assert.equal(last().groups['limbah-b3'].status, STATUS.IDLE)
})

test('stale / out-of-order: late response of an older request cannot overwrite a newer one', async () => {
  const { api, loader, last } = setup()
  loader.sync({ identity: 'U', active: true })
  await api.settle('limbah-b3', failResp)
  assert.equal(last().groups['limbah-b3'].status, STATUS.ERROR)
  loader.retryFailed()
  assert.equal(api.pending('limbah-b3').length, 1)
  await api.settle('limbah-b3', ok(6))
  assert.equal(last().counts['limbah-b3'], 6)
  assert.equal(last().groups['limbah-b3'].status, STATUS.SUCCESS)
})

test('unmount cleanup: dispose stops all publishing and later calls are ignored', async () => {
  const { api, loader, snaps } = setup()
  loader.sync({ identity: 'U', active: true })
  const published = snaps.length
  loader.dispose()
  await api.settle('limbah-b3', ok(3))
  await api.settle('recall', new Error('x'), { reject: true })
  assert.equal(snaps.length, published)

  const calls = api.calls.length
  loader.sync({ identity: 'OTHER', active: true })
  loader.refresh()
  loader.retryFailed()
  assert.equal(api.calls.length, calls)
  assert.equal(snaps.length, published)
})

test('StrictMode-style remount: a disposed loader never affects its replacement', async () => {
  const api = makeApi()
  const snapsA = []
  const snapsB = []
  const a = createPendingApprovalLoader({ fetchGroup: api.fetchGroup, onChange: (s) => snapsA.push(s) })
  a.sync({ identity: 'U', active: true })
  a.dispose()
  const b = createPendingApprovalLoader({ fetchGroup: api.fetchGroup, onChange: (s) => snapsB.push(s) })
  b.sync({ identity: 'U', active: true })
  const aCount = snapsA.length

  // resolve A's first request (stale) then B's
  api.calls[0].done = true
  api.calls[0].resolve(ok(7))
  await flush()
  assert.equal(snapsA.length, aCount)
  assert.equal(snapsB[snapsB.length - 1].total, 0)
})
