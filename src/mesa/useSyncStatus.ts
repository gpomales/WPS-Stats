import { useEffect, useState } from 'react'
import { startSync, subscribeSync, type SyncStatus } from './sync'

export function useSyncStatus(): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>({ pending: 0, online: true, lastError: null, lastSyncAt: null })
  useEffect(() => {
    startSync()
    const unsubscribe = subscribeSync(setStatus)
    return () => {
      unsubscribe()
    }
  }, [])
  return status
}
