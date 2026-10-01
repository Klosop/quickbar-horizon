use std::{fs, path::PathBuf, sync::RwLock};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::generated::contract::{OverlaySettings, SETTINGS_VERSION};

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

/// Parses a stored settings document. Every field is validated against the
/// shared contract (contract/settings.json); invalid or missing fields fall
/// back to their defaults, and legacy enum values are migrated. Returns the
/// settings and the schema version the document was written with.
fn parse_stored(json: &str) -> Option<(OverlaySettings, u32)> {
    let value: Value = serde_json::from_str(json).ok()?;
    Some((OverlaySettings::from_value(&value), OverlaySettings::stored_version(&value)))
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
        let stored = fs::read_to_string(&path).ok().and_then(|json| parse_stored(&json));
        let needs_migration = stored
            .as_ref()
            .is_some_and(|(_, version)| *version < SETTINGS_VERSION);

        let store = Self {
            path,
            backup_path,
            value: RwLock::new(stored.map(|(settings, _)| settings).unwrap_or_default()),
        };
        // Rewrite older files in the current schema. Unreadable files are left
        // untouched so a hand-edited typo is never silently replaced.
        if needs_migration {
            let _ = store.save(store.load());
        }
        store
    }

    pub fn load(&self) -> OverlaySettings {
        self.value.read().expect("settings lock poisoned").clone()
    }

    pub fn save(&self, settings: OverlaySettings) -> Result<(), SettingsError> {
        let settings = settings.sanitized();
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
    use super::parse_stored;
    use crate::generated::contract::{
        CategoryTabsPosition, GuideActivationMode, MenuPosition, OverlaySettings, SETTINGS_VERSION,
        SystemTabPosition,
    };

    #[test]
    fn v1_settings_keep_saved_values_and_gain_new_fields() {
        let legacy = r##"{
            "version": 1,
            "backgroundDim": false,
            "dimAmount": 45.0,
            "menuBlur": false,
            "menuOpacity": 85.0,
            "menuPosition": "left",
            "autoDismiss": false,
            "accentColor": "#4ADE80",
            "startAtLogin": false,
            "guideHoldMs": 650,
            "gameBarGuideDisabled": true,
            "onboardingComplete": true
        }"##;

        let (settings, version) = parse_stored(legacy).expect("legacy settings should parse");

        assert_eq!(version, 1);
        assert!(!settings.background_dim);
        assert_eq!(settings.dim_amount, 45);
        assert_eq!(settings.menu_opacity, 85);
        assert_eq!(settings.menu_position, MenuPosition::Left);
        assert_eq!(settings.accent_color, "#4ade80");
        assert_eq!(settings.guide_hold_ms, 650);
        assert!(settings.game_bar_guide_disabled);
        assert_eq!(settings.guide_activation_mode, GuideActivationMode::Hold);
        assert_eq!(settings.category_tabs_position, CategoryTabsPosition::MidTop);
        assert_eq!(settings.system_tab_position, SystemTabPosition::AboveSettings);
        assert!(settings.button_hints);
    }

    #[test]
    fn v5_category_positions_migrate_to_v6_names() {
        for (stored, expected) in [
            ("current", CategoryTabsPosition::Top),
            ("lower", CategoryTabsPosition::MidTop),
            ("middle", CategoryTabsPosition::Middle),
            ("bottom", CategoryTabsPosition::Bottom),
        ] {
            let json = format!(r#"{{ "version": 5, "categoryTabsPosition": "{stored}" }}"#);
            let (settings, _) = parse_stored(&json).expect("settings should parse");
            assert_eq!(settings.category_tabs_position, expected, "{stored}");
        }
    }

    #[test]
    fn out_of_range_and_unknown_values_fall_back_per_field() {
        let json = r##"{
            "dimAmount": 97,
            "menuOpacity": 12,
            "guideHoldMs": 1999,
            "menuPosition": "top",
            "systemTabPosition": "GROUPED",
            "guideActivationMode": "toggle",
            "accentColor": "blue",
            "autoDismiss": "yes"
        }"##;

        let (settings, version) = parse_stored(json).expect("settings should parse");
        let defaults = OverlaySettings::default();

        assert_eq!(version, 0);
        assert_eq!(settings.dim_amount, 80);
        assert_eq!(settings.menu_opacity, 30);
        assert_eq!(settings.guide_hold_ms, 1000);
        assert_eq!(settings.menu_position, defaults.menu_position);
        assert_eq!(settings.system_tab_position, defaults.system_tab_position);
        assert_eq!(settings.guide_activation_mode, defaults.guide_activation_mode);
        assert_eq!(settings.accent_color, defaults.accent_color);
        assert_eq!(settings.auto_dismiss, defaults.auto_dismiss);
    }

    #[test]
    fn integer_settings_snap_to_their_step() {
        let (settings, _) = parse_stored(r#"{ "dimAmount": 33, "guideHoldMs": 274.9 }"#).expect("parse");
        assert_eq!(settings.dim_amount, 35);
        assert_eq!(settings.guide_hold_ms, 250);
    }

    #[test]
    fn saved_documents_use_the_current_schema_and_round_trip() {
        let settings = OverlaySettings {
            category_tabs_position: CategoryTabsPosition::Bottom,
            guide_hold_ms: 400,
            ..OverlaySettings::default()
        };
        let json = serde_json::to_string(&settings).expect("serialize");

        assert!(json.contains(r#""categoryTabsPosition":"bottom""#));
        assert!(json.contains(&format!(r#""version":{SETTINGS_VERSION}"#)));
        let (parsed, version) = parse_stored(&json).expect("parse");
        assert_eq!(parsed, settings);
        assert_eq!(version, SETTINGS_VERSION);
    }

    #[test]
    fn unreadable_documents_are_rejected() {
        assert!(parse_stored("{ not json").is_none());
    }
}
