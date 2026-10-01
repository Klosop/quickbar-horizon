import { formatNotificationTime } from '../format'
import { Bell, CircleAlert, RefreshCw, Settings, Trash2, X } from '../generated/icons'
import type { NotificationFeedApi } from '../hooks/useNotificationFeed'
import type { RunCommand } from '../hooks/useSystemState'
import { launchNotificationApp, openWindowsSettings } from '../native'
import type { NotificationAccess } from '../types'

function permissionTitle(access: NotificationAccess) {
  if (access === 'package-required') return 'Packaged build required'
  if (access === 'denied') return 'Notification access denied'
  return 'Allow notification access'
}

interface NotificationsTabProps {
  notifications: NotificationFeedApi
  runCommand: RunCommand
  /** Opening a notification's app also closes Quickbar. */
  onLaunched: () => void
  reportError: (message: string) => void
}

export function NotificationsTab({ notifications, runCommand, onLaunched, reportError }: NotificationsTabProps) {
  const { feed, loading } = notifications
  const allowed = feed.access === 'allowed'

  return (
    <section className="qam-section notifications-section">
      <div className="section-toolbar">
        <span className="notification-access">
          <Bell size={18} />
          {allowed ? 'Windows Notifications' : 'Notification Access'}
        </span>
        <span className="picker-actions">
          <button
            type="button"
            data-focusable
            aria-label="Refresh notifications"
            title="Refresh"
            onClick={() => void notifications.load(false)}
          >
            <RefreshCw className={loading ? 'spin' : ''} size={17} />
          </button>
          {allowed && feed.items.length > 0 && (
            <button
              type="button"
              data-focusable
              aria-label="Clear all notifications"
              title="Clear all"
              onClick={notifications.clearAll}
            >
              <Trash2 size={17} />
            </button>
          )}
        </span>
      </div>

      {allowed ? (
        <div className="notification-list">
          {feed.items.length === 0 && (
            <div className="inline-unavailable notification-empty">
              <Bell size={24} />
              <span>
                <strong>You're all caught up</strong>
                <small>{feed.statusMessage || 'No current Windows notifications.'}</small>
              </span>
            </div>
          )}
          {feed.items.map((item) => (
            <article
              className="notification-item"
              key={item.id}
              role="button"
              tabIndex={0}
              data-focusable
              aria-label={`Open ${item.appName}`}
              onClick={() => {
                void launchNotificationApp(item.id)
                  .then(onLaunched)
                  .catch((cause) => reportError(String(cause)))
              }}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  event.currentTarget.click()
                }
              }}
            >
              <div className="notification-heading">
                <span>{item.appName}</span>
                <time>{formatNotificationTime(item.createdAt)}</time>
              </div>
              <strong>{item.title}</strong>
              {item.body && <p>{item.body}</p>}
              <button
                type="button"
                className="notification-dismiss"
                data-focusable
                aria-label={`Dismiss notification from ${item.appName}`}
                title="Dismiss"
                onClick={(event) => {
                  event.stopPropagation()
                  notifications.dismiss(item.id)
                }}
              >
                <X size={16} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="notification-permission">
          {feed.access === 'denied' || feed.access === 'package-required' ? <CircleAlert size={32} /> : <Bell size={32} />}
          <strong>{permissionTitle(feed.access)}</strong>
          <span>{feed.statusMessage || 'Quickbar needs Windows permission to read the notification feed.'}</span>
          {feed.access === 'unspecified' ? (
            <button type="button" className="primary-action" data-focusable onClick={() => void notifications.load(true)}>
              Allow Access
            </button>
          ) : (
            <button
              type="button"
              className="secondary-action"
              data-focusable
              onClick={() => void runCommand(openWindowsSettings('notifications'), false)}
            >
              <Settings size={17} /> Windows Settings
            </button>
          )}
        </div>
      )}
    </section>
  )
}
