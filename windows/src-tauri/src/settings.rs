use std::{fs, path::PathBuf, sync::RwLock};

use serde::{Deserialize, Serialize};

use crate::types::OverlaySettings;

#[derive(Debug, thiserror::Error)]
pub enum SettingsError {
    #[error("could not create the settings directory: {0}")]
    CreateDirectory(#[source] std::io::Error),
    #[error("could not serialize settings: {0}")]
    Serialize(#[from] serde_json::Error),
    #[error("could not write settings: {0}")]
    Write(#[source] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct SystemBackup {
    pub game_bar_backup_captured: bool,
    pub game_bar_guide_value: Option<u32>,
    pub energy_saver_backup_captured: bool,
    pub energy_saver_ac_threshold: Option<u32>,
    pub energy_saver_dc_threshold: Option<u32>,
}

fn is_category_tabs_position(value: &str) -> bool {
    matches!(value, "current" | "lower" | "middle" | "bottom")
}

fn is_system_tab_position(value: &str) -> bool {
    matches!(value, "grouped" | "above-settings" | "below-settings")
}

fn is_guide_activation_mode(value: &str) -> bool {
    matches!(value, "press" | "hold")
}

pub struct SettingsStore {
    path: PathBuf,
    backup_path: PathBuf,
    value: RwLock<OverlaySettings>,
}

impl SettingsStore {
    pub fn new() -> Self {
        let root = dirs::config_dir()
            .unwrap_or_else(std::env::temp_dir)
            .join("Quickbar Horizon");
        let path = root.join("settings.json");
        let backup_path = root.join("system-backup.json");
        let value = fs::read_to_string(&path)
            .ok()
            .and_then(|json| serde_json::from_str(&json).ok())
            .unwrap_or_default();

        let store = Self {
            path,
            backup_path,
            value: RwLock::new(value),
        };
        if store.load().version < 5 {
            let _ = store.save(store.load());
        }
        store
    }

    pub fn load(&self) -> OverlaySettings {
        self.value.read().expect("settings lock poisoned").clone()
    }

    pub fn save(&self, mut settings: OverlaySettings) -> Result<(), SettingsError> {
        settings.version = 5;
        settings.dim_amount = settings.dim_amount.clamp(0.0, 80.0);
        settings.menu_opacity = settings.menu_opacity.clamp(30.0, 100.0);
        settings.guide_hold_ms = settings.guide_hold_ms.clamp(50, 2_000);
        if settings.menu_position != "left" {
            settings.menu_position = "right".into();
        }
        if !is_category_tabs_position(&settings.category_tabs_position) {
            settings.category_tabs_position = "lower".into();
        }
        if !is_system_tab_position(&settings.system_tab_position) {
            settings.system_tab_position = "above-settings".into();
        }
        if !is_guide_activation_mode(&settings.guide_activation_mode) {
            settings.guide_activation_mode = "hold".into();
        }

        self.write_json(&self.path, &settings)?;
        *self.value.write().expect("settings lock poisoned") = settings;
        Ok(())
    }

    pub fn load_backup(&self) -> SystemBackup {
        fs::read_to_string(&self.backup_path)
            .ok()
            .and_then(|json| serde_json::from_str(&json).ok())
            .unwrap_or_default()
    }

    pub fn save_backup(&self, backup: &SystemBackup) -> Result<(), SettingsError> {
        self.write_json(&self.backup_path, backup)
    }

    fn write_json<T: Serialize>(&self, path: &PathBuf, value: &T) -> Result<(), SettingsError> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(SettingsError::CreateDirectory)?;
        }
        let json = serde_json::to_string_pretty(value)?;
        fs::write(path, json).map_err(SettingsError::Write)
    }
}

#[cfg(test)]
mod tests {
    use super::{is_category_tabs_position, is_guide_activation_mode, is_system_tab_position};

    #[test]
    fn category_tab_position_accepts_only_supported_values() {
        for value in ["current", "lower", "middle", "bottom"] {
            assert!(is_category_tabs_position(value));
        }

        for value in ["", "top", "center", "LOWER"] {
            assert!(!is_category_tabs_position(value));
        }
    }

    #[test]
    fn system_tab_position_accepts_only_supported_values() {
        for value in ["grouped", "above-settings", "below-settings"] {
            assert!(is_system_tab_position(value));
        }

        for value in ["", "above", "below", "GROUPED"] {
            assert!(!is_system_tab_position(value));
        }
    }

    #[test]
    fn guide_activation_mode_accepts_only_supported_values() {
        for value in ["press", "hold"] {
            assert!(is_guide_activation_mode(value));
        }

        for value in ["", "toggle", "PRESS"] {
            assert!(!is_guide_activation_mode(value));
        }
    }
}
