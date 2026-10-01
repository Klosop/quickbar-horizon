use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize, Runtime};

static VISIBLE: AtomicBool = AtomicBool::new(false);

#[cfg(target_os = "windows")]
use windows::Win32::{
    Foundation::{POINT, RECT},
    Graphics::Gdi::{
        GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITOR_DEFAULTTONULL, MONITORINFO,
        MonitorFromPoint, MonitorFromWindow,
    },
    UI::WindowsAndMessaging::{GetCursorPos, GetForegroundWindow},
};

pub fn show<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "overlay window is unavailable".to_string())?;

    #[cfg(target_os = "windows")]
    unsafe {
        let foreground = GetForegroundWindow();
        let monitor = MonitorFromWindow(foreground, MONITOR_DEFAULTTONULL);
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        let mut monitor_found = GetMonitorInfoW(monitor, &mut info).as_bool();

        if !monitor_found {
            let mut cursor = POINT::default();
            if GetCursorPos(&mut cursor).is_ok() {
                let cursor_monitor = MonitorFromPoint(cursor, MONITOR_DEFAULTTONEAREST);
                monitor_found = GetMonitorInfoW(cursor_monitor, &mut info).as_bool();
            }
        }

        if monitor_found {
            place_window(&window, info.rcMonitor)?;
        }
    }

    window.show().map_err(|error| error.to_string())?;
    set_visible(true);
    window
        .emit("request-overlay-open", ())
        .map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn place_window<R: Runtime>(window: &tauri::WebviewWindow<R>, rect: RECT) -> Result<(), String> {
    let width = (rect.right - rect.left).max(1) as u32;
    let height = (rect.bottom - rect.top).max(1) as u32;
    window
        .set_position(PhysicalPosition::new(rect.left, rect.top))
        .map_err(|error| error.to_string())?;
    window
        .set_size(PhysicalSize::new(width, height))
        .map_err(|error| error.to_string())
}

pub fn hide<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<(), String> {
    app.get_webview_window("main")
        .ok_or_else(|| "overlay window is unavailable".to_string())?
        .hide()
        .map_err(|error| error.to_string())?;
    set_visible(false);
    Ok(())
}

/// Whether the overlay window is shown. Kept in sync by `show`/`hide` so
/// background threads never need a main-thread `is_visible()` round-trip.
pub fn is_visible() -> bool {
    VISIBLE.load(Ordering::Acquire)
}

fn set_visible(visible: bool) {
    if VISIBLE.swap(visible, Ordering::AcqRel) != visible {
        crate::controller::wake();
    }
}

pub fn toggle<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "overlay window is unavailable".to_string())?;
    if window.is_visible().map_err(|error| error.to_string())? {
        window
            .emit("request-overlay-close", ())
            .map_err(|error| error.to_string())
    } else {
        show(app)
    }
}
