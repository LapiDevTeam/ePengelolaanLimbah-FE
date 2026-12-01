// Loader for the Berita Acara "Pending Approval" counters (dashboard card + sidebar badges).
//
// Pure JS (no React) so it can be unit tested with `node --test`.
// Guarantees:
//  - each group loads independently and publishes as soon as it resolves
//  - loading / error are distinct from a genuine zero
//  - a failed group never wipes the counts of groups that succeeded
//  - responses from a previous identity (epoch) or after dispose() are ignored
//  - a group that is already in flight is never requested twice

export const BAP_PENDING_GROUPS = ['limbah-b3', 'recall', 'recall-precursor']

export const STATUS = {
  IDLE: 'idle',
  LOADING: 'loading',
  SUCCESS: 'success',
  ERROR: 'error',
}

// Turns a getBeritaAcara() response into a count, or throws when the response
// is not a successful one (api.getBeritaAcara swallows HTTP errors and returns
// { data: { success: false } }, which must NOT be read as "zero pending").
export const countSignableRows = (response) => {
  const body = response && response.data
  if (!body || body.success !== true) {
    throw new Error((body && body.message) || 'Gagal memuat Berita Acara')
  }
  const rows = body.data == null ? [] : body.data
  if (!Array.isArray(rows)) throw new Error('Format data Berita Acara tidak valid')
  return rows.filter((row) => row && row.can_sign === true).length
}

const emptyGroup = () => ({ status: STATUS.IDLE, count: 0, hasValue: false, error: null })

const buildSnapshot = (groups, groupNames) => {
  const counts = {}
  let isLoading = false
  let hasError = false
  let hasAnyValue = false
  let allSettled = true
  groupNames.forEach((name) => {
    const g = groups[name]
    counts[name] = g.count
    if (g.status === STATUS.LOADING || g.status === STATUS.IDLE) {
      isLoading = isLoading || g.status === STATUS.LOADING
      allSettled = false
    }
    if (g.status === STATUS.ERROR) hasError = true
    if (g.hasValue) hasAnyValue = true
  })
  return {
    groups: { ...groups },
    counts,
    total: groupNames.reduce((sum, name) => sum + counts[name], 0),
    isLoading,
    hasError,
    // some groups have a value while others failed => numbers may be incomplete
    isPartial: hasError && hasAnyValue,
    // every group answered successfully => a total of 0 is a real zero
    isSettledOk: allSettled && !hasError,
  }
}

export const createPendingApprovalLoader = ({
  fetchGroup,
  onChange,
  groups: groupNames = BAP_PENDING_GROUPS,
  onError = () => {},
}) => {
  let disposed = false
  let epoch = 0
  let identityKey = null
  let wasActive = false
  let seq = 0
  let state = {}
  let inFlight = {} // group -> request seq
  let snapshot

  const resetState = () => {
    state = {}
    groupNames.forEach((name) => {
      state[name] = emptyGroup()
    })
    inFlight = {}
  }

  const publish = () => {
    snapshot = buildSnapshot(state, groupNames)
    if (!disposed) onChange(snapshot)
  }

  const loadGroup = (name) => {
    if (inFlight[name] !== undefined) return // dedupe
    const myEpoch = epoch
    const mySeq = ++seq
    inFlight[name] = mySeq
    state[name] = { ...state[name], status: STATUS.LOADING, error: null }

    let request
    try {
      request = Promise.resolve(fetchGroup(name))
    } catch (error) {
      request = Promise.reject(error)
    }
    request
      .then(countSignableRows)
      .then(
        (count) => ({ ok: true, count }),
        (error) => ({ ok: false, error }),
      )
      .then((result) => {
        if (disposed || myEpoch !== epoch || inFlight[name] !== mySeq) return // stale
        delete inFlight[name]
        if (result.ok) {
          state[name] = { status: STATUS.SUCCESS, count: result.count, hasValue: true, error: null }
        } else {
          onError(name, result.error)
          // keep the last known count (if any) so other info is not lost
          state[name] = {
            ...state[name],
            status: STATUS.ERROR,
            error: (result.error && result.error.message) || 'Gagal memuat',
          }
        }
        publish()
      })
  }

  const run = (names) => {
    if (disposed) return
    names.forEach(loadGroup)
    publish()
  }

  resetState()
  snapshot = buildSnapshot(state, groupNames)

  return {
    getSnapshot: () => snapshot,

    // Reload every group that is not already in flight.
    refresh: () => run(groupNames),

    // Reload only the groups that failed (used by the "Coba lagi" button).
    retryFailed: () => run(groupNames.filter((name) => state[name].status === STATUS.ERROR)),

    // Called from an effect with the current auth identity and whether the
    // dashboard is the visible page.
    //  - identity (re)ready or changed: drop old data, ignore old responses, load all
    //  - identity missing: drop everything, do not fetch
    //  - dashboard shown again: refresh (counts stay visible while refreshing)
    sync: ({ identity, active }) => {
      if (disposed) return
      const key = identity || null
      if (key !== identityKey) {
        identityKey = key
        epoch += 1
        resetState()
        wasActive = Boolean(active)
        if (key) run(groupNames)
        else publish()
        return
      }
      if (key && active && !wasActive) run(groupNames)
      wasActive = Boolean(active)
    },

    dispose: () => {
      disposed = true
      epoch += 1
      inFlight = {}
    },
  }
}
