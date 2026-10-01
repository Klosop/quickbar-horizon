import { useCallback, useState } from 'react'
import { clearNotifications, dismissNotification, getNotifications } from '../native'
import type { NotificationFeed } from '../types'

const EMPTY_FEED: NotificationFeed = {
  access: 'unspecified',
  items: [],
  statusMessage: '',
}

export function useNotificationFeed(reportError: (message: string) => void) {
  const [feed, setFeed] = useState<NotificationFeed>(EMPTY_FEED)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async (requestAccess = false) => {
    setLoading(true)
    try {
      setFeed(await getNotifications(requestAccess))
    } catch (cause) {
      reportError(String(cause))
    } finally {
      setLoading(false)
    }
  }, [reportError])

  const clearAll = () => {
    void clearNotifications()
      .then(() => setFeed((current) => ({ ...current, items: [] })))
      .catch((cause) => reportError(String(cause)))
  }

  const dismiss = (id: number) => {
    void dismissNotification(id)
      .then(() => setFeed((current) => ({
        ...current,
        items: current.items.filter((entry) => entry.id !== id),
      })))
      .catch((cause) => reportError(String(cause)))
  }

  return { feed, loading, load, clearAll, dismiss }
}

export type NotificationFeedApi = ReturnType<typeof useNotificationFeed>
