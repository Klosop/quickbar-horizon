/** m:ss for media positions. */
export function formatTime(seconds: number) {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

/** Remaining battery time, e.g. "1h 5m remaining". */
export function formatDuration(seconds: number | null) {
  if (seconds === null) return 'Calculating'
  const minutes = Math.max(0, Math.round(seconds / 60))
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return hours > 0 ? `${hours}h ${remainder}m remaining` : `${remainder}m remaining`
}

/** Locale time of day for a notification timestamp (ms since epoch). */
export function formatNotificationTime(timestamp: number) {
  if (!timestamp) return ''
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestamp))
}
