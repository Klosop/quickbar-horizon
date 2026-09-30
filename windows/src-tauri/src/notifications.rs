use windows::UI::Notifications::{
    KnownNotificationBindings,
    Management::{UserNotificationListener, UserNotificationListenerAccessStatus},
    NotificationKinds,
};

use crate::types::{NotificationAccess, NotificationFeed, NotificationItem};

pub fn feed(request_access: bool) -> NotificationFeed {
    match try_feed(request_access) {
        Ok(feed) => feed,
        Err(message) => {
            let access = if message.contains("userNotificationListener capability") {
                NotificationAccess::PackageRequired
            } else {
                NotificationAccess::Unavailable
            };
            NotificationFeed {
                access,
                items: Vec::new(),
                status_message: message,
            }
        }
    }
}

pub fn launch_app(id: u32) -> Result<(), String> {
    let listener = UserNotificationListener::Current().map_err(|error| error.to_string())?;
    let notification = listener
        .GetNotification(id)
        .map_err(|error| error.to_string())?;
    let app_info = notification.AppInfo().map_err(|error| error.to_string())?;
    let app_user_model_id = app_info
        .AppUserModelId()
        .map_err(|error| error.to_string())?;
    let package = app_info.Package().map_err(|error| error.to_string())?;
    let entries = package
        .GetAppListEntries()
        .map_err(|error| error.to_string())?;

    for index in 0..entries.Size().map_err(|error| error.to_string())? {
        let entry = entries.GetAt(index).map_err(|error| error.to_string())?;
        let entry_id = entry.AppUserModelId().map_err(|error| error.to_string())?;
        if entry_id == app_user_model_id {
            let launched =
                pollster::block_on(entry.LaunchAsync().map_err(|error| error.to_string())?)
                    .map_err(|error| error.to_string())?;
            return launched
                .then_some(())
                .ok_or_else(|| "Windows could not launch the notification's app.".into());
        }
    }

    Err("The notification's app does not expose a launchable entry.".into())
}

pub fn dismiss(id: u32) -> Result<(), String> {
    let listener = UserNotificationListener::Current().map_err(|error| error.to_string())?;
    listener
        .RemoveNotification(id)
        .map_err(|error| error.to_string())
}

pub fn clear() -> Result<(), String> {
    let listener = UserNotificationListener::Current().map_err(|error| error.to_string())?;
    listener
        .ClearNotifications()
        .map_err(|error| error.to_string())
}

fn try_feed(request_access: bool) -> Result<NotificationFeed, String> {
    let listener = UserNotificationListener::Current().map_err(|error| error.to_string())?;
    let mut status = listener
        .GetAccessStatus()
        .map_err(|error| error.to_string())?;

    if request_access && status != UserNotificationListenerAccessStatus::Allowed {
        let operation = listener.RequestAccessAsync().map_err(|error| {
            format!(
                "Notification permission requires a packaged build with the userNotificationListener capability: {error}"
            )
        })?;
        status = pollster::block_on(operation).map_err(|error| {
            format!(
                "Notification permission requires a packaged build with the userNotificationListener capability: {error}"
            )
        })?;
    }

    if status != UserNotificationListenerAccessStatus::Allowed {
        return Ok(NotificationFeed {
            access: if status == UserNotificationListenerAccessStatus::Denied {
                NotificationAccess::Denied
            } else {
                NotificationAccess::Unspecified
            },
            items: Vec::new(),
            status_message: if status == UserNotificationListenerAccessStatus::Denied {
                "Windows notification access is denied.".into()
            } else {
                "Allow notification access to show the Windows notification feed.".into()
            },
        });
    }

    let operation = listener
        .GetNotificationsAsync(NotificationKinds::Toast)
        .map_err(|error| error.to_string())?;
    let notifications = pollster::block_on(operation).map_err(|error| error.to_string())?;
    let mut items = Vec::new();

    for index in 0..notifications.Size().map_err(|error| error.to_string())? {
        let notification = notifications
            .GetAt(index)
            .map_err(|error| error.to_string())?;
        let app_name = notification
            .AppInfo()
            .and_then(|info| info.DisplayInfo())
            .and_then(|display| display.DisplayName())
            .map(|name| name.to_string())
            .unwrap_or_else(|_| "Windows app".into());
        let visual = notification
            .Notification()
            .and_then(|value| value.Visual())
            .map_err(|error| error.to_string())?;
        let template =
            KnownNotificationBindings::ToastGeneric().map_err(|error| error.to_string())?;
        let binding = visual
            .GetBinding(&template)
            .map_err(|error| error.to_string())?;
        let text_elements = binding
            .GetTextElements()
            .map_err(|error| error.to_string())?;
        let mut text = Vec::new();
        for text_index in 0..text_elements.Size().map_err(|error| error.to_string())? {
            let value = text_elements
                .GetAt(text_index)
                .and_then(|element| element.Text())
                .map(|value| value.to_string())
                .unwrap_or_default();
            if !value.trim().is_empty() {
                text.push(value);
            }
        }
        let title = text.first().cloned().unwrap_or_else(|| app_name.clone());
        let body = text.into_iter().skip(1).collect::<Vec<_>>().join("\n");
        let created_at = notification
            .CreationTime()
            .map(|value| windows_ticks_to_unix_ms(value.UniversalTime))
            .unwrap_or(0);

        items.push(NotificationItem {
            id: notification.Id().map_err(|error| error.to_string())?,
            app_name,
            title,
            body,
            created_at,
        });
    }

    items.sort_by(|left, right| right.created_at.cmp(&left.created_at));
    Ok(NotificationFeed {
        access: NotificationAccess::Allowed,
        status_message: if items.is_empty() {
            "No current Windows notifications.".into()
        } else {
            String::new()
        },
        items,
    })
}

fn windows_ticks_to_unix_ms(ticks: i64) -> i64 {
    const WINDOWS_TO_UNIX_EPOCH_TICKS: i64 = 116_444_736_000_000_000;
    ticks
        .saturating_sub(WINDOWS_TO_UNIX_EPOCH_TICKS)
        .saturating_div(10_000)
}
