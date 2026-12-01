import { useEffect, useMemo, useRef, useState } from 'react'
import api from '../services/api'
import { createPendingApprovalLoader } from '../utils/pendingApprovalLoader'

// Stable string describing "who is logged in" (incl. delegation). A new profile
// object for the same person yields the same key, so it does not refetch.
export const getAuthIdentityKey = (user) => {
  if (!user) return null
  const base = user.log_NIK ?? user.id ?? user.user_id ?? user.username ?? 'user'
  const d = user.delegatedTo
  const delegated = d ? (d.log_NIK ?? d.id ?? d.user_id ?? JSON.stringify(d)) : ''
  return `${base}|${delegated}`
}

// Loads BAP pending-approval counters per group.
//  - identity: from getAuthIdentityKey(); refetches when it becomes ready/changes
//  - active: true while the dashboard is shown; refetches on return to it
export const usePendingApprovals = ({ identity, active }) => {
  const loaderRef = useRef(null)
  const [snapshot, setSnapshot] = useState(null)

  useEffect(() => {
    const loader = createPendingApprovalLoader({
      fetchGroup: (group) => api.getBeritaAcara({ page: 1, limit: 1000, group }),
      onChange: setSnapshot,
      onError: (group, error) => console.error(`Error fetching Berita Acara pending approvals (${group}):`, error),
    })
    loaderRef.current = loader
    setSnapshot(loader.getSnapshot())
    return () => {
      loader.dispose()
      loaderRef.current = null
    }
  }, [])

  useEffect(() => {
    if (loaderRef.current) loaderRef.current.sync({ identity, active })
  }, [identity, active])

  return useMemo(
    () => ({
      snapshot,
      retry: () => loaderRef.current && loaderRef.current.retryFailed(),
    }),
    [snapshot],
  )
}
