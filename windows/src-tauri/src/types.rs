use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum PowerMode {
    Efficiency,
    Balanced,
    Performance,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum PowerSource {
    Ac,
    Battery,
    Unknown,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum NotificationAccess {
    Allowed,
    Denied,
    Unspecified,
    PackageRequired,
    Unavailable,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub audio: bool,
    pub microphone: bool,
    pub brightness: bool,
    pub wifi: bool,
    pub bluetooth: bool,
    pub battery: bool,
    pub energy_saver: bool,
    pub power_modes: bool,
    pub wifi_networks: bool,
    pub bluetooth_devices: bool,
    pub notifications: bool,
    pub sleep: bool,
    pub hibernate: bool,
    pub media: bool,
    pub game_input: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaState {
    pub available: bool,
    pub application_name: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub is_playing: bool,
    pub can_play: bool,
    pub can_pause: bool,
    pub can_previous: bool,
    pub can_next: bool,
    pub can_seek: bool,
    pub status_message: String,
    pub position_seconds: f64,
    pub duration_seconds: f64,
    pub thumbnail_data_url: Option<String>,
}

impl Default for MediaState {
    fn default() -> Self {
        Self {
            available: false,
            application_name: String::new(),
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            is_playing: false,
            can_play: false,
            can_pause: false,
            can_previous: false,
            can_next: false,
            can_seek: false,
            status_message: String::new(),
            position_seconds: 0.0,
            duration_seconds: 0.0,
            thumbnail_data_url: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioOutputDevice {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetwork {
    pub ssid: String,
    pub profile_name: String,
    pub signal_quality: u32,
    pub connected: bool,
    pub saved: bool,
    pub secured: bool,
    pub connectable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BluetoothDeviceInfo {
    pub id: String,
    pub name: String,
    pub connected: bool,
    pub low_energy: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationItem {
    pub id: u32,
    pub app_name: String,
    pub title: String,
    pub body: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationFeed {
    pub access: NotificationAccess,
    pub items: Vec<NotificationItem>,
    pub status_message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Telemetry {
    pub cpu_percent: f32,
    pub gpu_percent: Option<f32>,
    pub memory_percent: f32,
    pub memory_used_gb: f64,
    pub memory_total_gb: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemSnapshot {
    pub capabilities: Capabilities,
    pub volume: f32,
    pub muted: bool,
    pub microphone_muted: bool,
    pub brightness: Option<f32>,
    pub wifi_enabled: bool,
    pub bluetooth_enabled: bool,
    pub airplane_mode_enabled: bool,
    pub power_mode: PowerMode,
    pub ac_power_mode: PowerMode,
    pub dc_power_mode: PowerMode,
    pub power_source: PowerSource,
    pub battery_percent: Option<f32>,
    pub battery_charging: bool,
    pub energy_saver_enabled: bool,
    pub energy_saver_always_on: bool,
    pub battery_remaining_seconds: Option<u32>,
    pub controller_connected: bool,
    pub audio_output_id: Option<String>,
    pub audio_outputs: Vec<AudioOutputDevice>,
    pub telemetry: Telemetry,
    pub media: MediaState,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct OverlaySettings {
    pub version: u32,
    pub background_dim: bool,
    pub dim_amount: f32,
    pub menu_opacity: f32,
    pub menu_position: String,
    pub category_tabs_position: String,
    pub system_tab_position: String,
    pub auto_dismiss: bool,
    pub accent_color: String,
    pub start_at_login: bool,
    pub guide_activation_mode: String,
    pub guide_hold_ms: u64,
    pub game_bar_guide_disabled: bool,
    pub onboarding_complete: bool,
}

impl Default for OverlaySettings {
    fn default() -> Self {
        Self {
            version: 5,
            background_dim: true,
            dim_amount: 30.0,
            menu_opacity: 100.0,
            menu_position: "right".into(),
            category_tabs_position: "lower".into(),
            system_tab_position: "above-settings".into(),
            auto_dismiss: true,
            accent_color: "#1a9fff".into(),
            start_at_login: false,
            guide_activation_mode: "hold".into(),
            guide_hold_ms: 250,
            game_bar_guide_disabled: false,
            onboarding_complete: false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::OverlaySettings;

    #[test]
    fn legacy_overlay_settings_keep_saved_values_and_gain_tab_position() {
        let legacy = r##"{
            "version": 1,
            "backgroundDim": false,
            "dimAmount": 45.0,
            "menuBlur": false,
            "menuBlurAmount": 8.0,
            "menuOpacity": 85.0,
            "menuPosition": "left",
            "autoDismiss": false,
            "accentColor": "#4ade80",
            "startAtLogin": false,
            "guideHoldMs": 650,
            "gameBarGuideDisabled": true,
            "onboardingComplete": true
        }"##;

        let settings: OverlaySettings =
            serde_json::from_str(legacy).expect("legacy settings should deserialize");

        assert_eq!(settings.version, 1);
        assert_eq!(settings.menu_position, "left");
        assert_eq!(settings.accent_color, "#4ade80");
        assert_eq!(settings.guide_hold_ms, 650);
        assert_eq!(settings.guide_activation_mode, "hold");
        assert_eq!(settings.category_tabs_position, "lower");
        assert_eq!(settings.system_tab_position, "above-settings");
    }
}
