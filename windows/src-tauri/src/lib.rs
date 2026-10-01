mod audio_events;
mod bluetooth;
mod brightness;
mod controller;
mod generated;
mod notifications;
mod overlay;
mod power;
mod settings;
mod system;
mod types;
mod wifi;

use std::{sync::Arc, thread, time::Duration};

use generated::contract::OverlaySettings;
use settings::SettingsStore;
use system::SystemService;
use tauri::{
    Emitter, Manager, State,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_plugin_autostart::ManagerExt as AutostartManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use types::{BluetoothDeviceInfo, NotificationFeed, PowerMode, SystemSnapshot, WifiNetwork};

struct AppState {
    settings: Arc<SettingsStore>,
    system: Arc<SystemService>,
}

/// Runs blocking Windows work (COM/WinRT round-trips, WMI, child processes) on
/// the blocking pool. Synchronous Tauri commands run on the main thread, where
/// a slow call would stall the window and its animations.
async fn blocking<T, F>(work: F) -> Result<T, String>
where
    F: FnOnce() -> Result<T, String> + Send + 'static,
    T: Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn get_system_snapshot(state: State<'_, AppState>) -> Result<SystemSnapshot, String> {
    let system = Arc::clone(&state.system);
    blocking(move || Ok(system.snapshot())).await
}

#[tauri::command]
fn load_settings(state: State<'_, AppState>) -> OverlaySettings {
    state.settings.load()
}

#[tauri::command]
fn save_settings(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    settings: OverlaySettings,
) -> Result<(), String> {
    let autostart = app.autolaunch();
    if settings.start_at_login {
        if !autostart.is_enabled().map_err(|error| error.to_string())? {
            autostart.enable().map_err(|error| error.to_string())?;
        }
    } else {
        // Always remove stale entries; plugin state detection can lag behind the registry.
        autostart.disable().map_err(|error| error.to_string())?;
    }
    state
        .settings
        .save(settings)
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn set_master_volume(value: f32) -> Result<(), String> {
    blocking(move || system::set_master_volume(value)).await
}

#[tauri::command]
async fn set_master_mute(muted: bool) -> Result<(), String> {
    blocking(move || system::set_master_mute(muted)).await
}

#[tauri::command]
async fn set_microphone_mute(muted: bool) -> Result<(), String> {
    blocking(move || system::set_microphone_mute(muted)).await
}

#[tauri::command]
async fn set_brightness(value: f32, state: State<'_, AppState>) -> Result<(), String> {
    let system = Arc::clone(&state.system);
    blocking(move || system.set_brightness(value)).await
}

#[tauri::command]
async fn set_radio_enabled(kind: String, enabled: bool) -> Result<(), String> {
    blocking(move || system::set_radio_enabled(&kind, enabled)).await
}

#[tauri::command]
async fn set_airplane_mode(enabled: bool) -> Result<(), String> {
    blocking(move || system::set_airplane_mode(enabled)).await
}

#[tauri::command]
async fn set_audio_output(device_id: String) -> Result<(), String> {
    blocking(move || system::set_audio_output(&device_id)).await
}

#[tauri::command]
async fn set_power_mode(source: String, mode: PowerMode) -> Result<(), String> {
    blocking(move || power::set_power_mode(&source, mode)).await
}

#[tauri::command]
fn set_energy_saver_always_on(enabled: bool) -> Result<(), String> {
    power::set_energy_saver_always_on(enabled)
}

#[tauri::command]
async fn get_wifi_networks(scan: bool) -> Result<Vec<WifiNetwork>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if scan {
            wifi::scan()?;
            std::thread::sleep(Duration::from_millis(350));
        }
        wifi::networks()
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn connect_wifi(profile_name: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || wifi::connect(&profile_name))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn disconnect_wifi() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(wifi::disconnect)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn get_bluetooth_devices() -> Result<Vec<BluetoothDeviceInfo>, String> {
    tauri::async_runtime::spawn_blocking(bluetooth::paired_devices)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn get_notifications(request_access: bool) -> NotificationFeed {
    tauri::async_runtime::spawn_blocking(move || notifications::feed(request_access))
        .await
        .unwrap_or_else(|error| NotificationFeed {
            access: types::NotificationAccess::Unavailable,
            items: Vec::new(),
            status_message: error.to_string(),
        })
}

#[tauri::command]
async fn launch_notification_app(id: u32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || notifications::launch_app(id))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn dismiss_notification(id: u32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || notifications::dismiss(id))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn clear_notifications() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(notifications::clear)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn perform_system_action(action: String) -> Result<(), String> {
    // Sleep/hibernate return only after the machine resumes.
    blocking(move || power::perform_system_action(&action)).await
}

#[tauri::command]
fn open_onscreen_keyboard() -> Result<(), String> {
    power::open_onscreen_keyboard()
}

#[tauri::command]
async fn control_media(action: String) -> Result<(), String> {
    blocking(move || system::control_media(&action)).await
}

#[tauri::command]
async fn seek_media(position_seconds: f64) -> Result<(), String> {
    blocking(move || system::seek_media(position_seconds)).await
}

/// Artwork for `MediaState.artworkKey`; fetched once per track instead of
/// travelling (up to 4 MB of base64) with every periodic snapshot.
#[tauri::command]
async fn get_media_artwork(key: String, state: State<'_, AppState>) -> Result<Option<String>, String> {
    let system = Arc::clone(&state.system);
    blocking(move || Ok(system.media_artwork(&key))).await
}

#[tauri::command]
fn open_windows_settings(page: String) -> Result<(), String> {
    system::open_windows_settings(&page)
}

#[tauri::command]
fn configure_game_bar(disable_guide: bool, state: State<'_, AppState>) -> Result<bool, String> {
    system::configure_game_bar(disable_guide, &state.settings)
}

#[tauri::command]
fn hide_overlay(app: tauri::AppHandle) -> Result<(), String> {
    overlay::hide(&app)
}

#[tauri::command]
fn exit_application(app: tauri::AppHandle, state: State<'_, AppState>) {
    restore_game_bar(&state);
    app.exit(0);
}

fn restore_game_bar(state: &AppState) {
    if state.settings.load().game_bar_guide_disabled {
        let _ = system::restore_game_bar_binding(&state.settings);
    }
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Quickbar", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Exit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;

    let mut builder = TrayIconBuilder::with_id("quickbar-horizon")
        .tooltip("Quickbar Horizon")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => {
                let _ = overlay::show(app);
            }
            "quit" => {
                let state = app.state::<AppState>();
                restore_game_bar(&state);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let _ = overlay::toggle(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

fn start_snapshot_publisher(app: tauri::AppHandle, system: Arc<SystemService>) {
    thread::Builder::new()
        .name("quickbar-system-state".into())
        .spawn(move || {
            let mut audio_generation = system.audio_generation();
            loop {
                audio_generation =
                    system.wait_for_audio_change(audio_generation, Duration::from_millis(1_500));
                if overlay::is_visible() {
                    let _ = app.emit("system-state", system.snapshot());
                }
            }
        })
        .expect("could not start system state publisher");
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--background"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        let _ = overlay::toggle(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            let settings = Arc::new(SettingsStore::new());
            let autostart = app.autolaunch();
            if settings.load().start_at_login {
                let _ = autostart.enable();
            } else {
                let _ = autostart.disable();
            }

            let game_input_available =
                controller::start(app.handle().clone(), Arc::clone(&settings));
            let system = Arc::new(SystemService::new(game_input_available));

            app.manage(AppState {
                settings: Arc::clone(&settings),
                system: Arc::clone(&system),
            });

            build_tray(app)?;
            app.global_shortcut().register("Ctrl+Alt+Q")?;
            start_snapshot_publisher(app.handle().clone(), system);

            if settings.load().game_bar_guide_disabled {
                let _ = system::configure_game_bar(true, &settings);
            }

            let background = std::env::args().any(|argument| argument == "--background");
            if !background {
                overlay::show(app.handle()).map_err(std::io::Error::other)?;
            }

            if let Some(window) = app.get_webview_window("main") {
                window.on_window_event({
                    let window = window.clone();
                    move |event| {
                        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                            api.prevent_close();
                            let _ = overlay::hide(window.app_handle());
                        }
                    }
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_system_snapshot,
            load_settings,
            save_settings,
            set_master_volume,
            set_master_mute,
            set_microphone_mute,
            set_brightness,
            set_radio_enabled,
            set_airplane_mode,
            set_audio_output,
            set_power_mode,
            set_energy_saver_always_on,
            get_wifi_networks,
            connect_wifi,
            disconnect_wifi,
            get_bluetooth_devices,
            get_notifications,
            launch_notification_app,
            dismiss_notification,
            clear_notifications,
            perform_system_action,
            open_onscreen_keyboard,
            control_media,
            seek_media,
            get_media_artwork,
            open_windows_settings,
            configure_game_bar,
            hide_overlay,
            exit_application,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Quickbar Horizon");
}
