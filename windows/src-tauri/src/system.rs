use std::{
    process::Command,
    sync::Mutex,
    time::{Duration, Instant},
};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use windows::{
    Devices::Radios::{Radio, RadioAccessStatus, RadioKind, RadioState},
    Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionMediaProperties,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    },
    Storage::Streams::DataReader,
    Win32::{
        Devices::FunctionDiscovery::PKEY_Device_FriendlyName,
        Foundation::FILETIME,
        Media::Audio::{
            DEVICE_STATE_ACTIVE, ERole, Endpoints::IAudioEndpointVolume, IMMDevice,
            IMMDeviceEnumerator, MMDeviceEnumerator, eCapture, eCommunications, eConsole,
            eMultimedia, eRender,
        },
        System::{
            Com::{
                CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
                STGM_READ, StructuredStorage::PropVariantToStringAlloc,
            },
            SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX},
            Threading::GetSystemTimes,
        },
    },
    core::{GUID, HRESULT, IUnknown, IUnknown_Vtbl, Interface, PCWSTR},
};

use crate::{
    audio_events::AudioChangeSignal,
    brightness::BrightnessService,
    controller, power,
    settings::{SettingsStore, SystemBackup},
    types::{
        AudioOutputDevice, Capabilities, MediaState, PowerMode, PowerSource, SystemSnapshot,
        Telemetry,
    },
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
use windows::{
    Win32::{
        Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS},
        System::Registry::{
            HKEY_CURRENT_USER, REG_DWORD, RRF_RT_REG_DWORD, RegDeleteKeyValueW, RegGetValueW,
            RegSetKeyValueW,
        },
    },
    core::w,
};

// Under HKEY_CURRENT_USER.
const GAME_BAR_KEY: PCWSTR = w!("Software\\Microsoft\\GameBar");
const GAME_BAR_GUIDE_VALUE: PCWSTR = w!("UseNexusForGameBarEnabled");
const POLICY_CONFIG_CLIENT: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

#[repr(transparent)]
struct IPolicyConfig(IUnknown);

impl Clone for IPolicyConfig {
    fn clone(&self) -> Self {
        Self(self.0.clone())
    }
}

unsafe impl Interface for IPolicyConfig {
    type Vtable = IPolicyConfigVtable;
    const IID: GUID = GUID::from_u128(0xf8679f50_850a_41cf_9c72_430f290290c8);
}

#[repr(C)]
#[allow(non_snake_case)]
struct IPolicyConfigVtable {
    base__: IUnknown_Vtbl,
    GetMixFormat: usize,
    GetDeviceFormat: usize,
    ResetDeviceFormat: usize,
    SetDeviceFormat: usize,
    GetProcessingPeriod: usize,
    SetProcessingPeriod: usize,
    GetShareMode: usize,
    SetShareMode: usize,
    GetPropertyValue: usize,
    SetPropertyValue: usize,
    SetDefaultEndpoint: unsafe extern "system" fn(*mut std::ffi::c_void, PCWSTR, ERole) -> HRESULT,
    SetEndpointVisibility: usize,
}

impl IPolicyConfig {
    unsafe fn set_default_endpoint(&self, device_id: PCWSTR, role: ERole) -> Result<(), String> {
        unsafe {
            (Interface::vtable(self).SetDefaultEndpoint)(Interface::as_raw(self), device_id, role)
                .ok()
                .map_err(|error| error.to_string())
        }
    }
}

#[derive(Clone, Copy)]
struct CpuTimes {
    idle: u64,
    kernel: u64,
    user: u64,
}

pub struct SystemService {
    previous_cpu: Mutex<Option<CpuTimes>>,
    media_artwork: Mutex<MediaArtworkCache>,
    brightness: BrightnessService,
    audio_changes: AudioChangeSignal,
    game_input_available: bool,
}

#[derive(Default)]
struct MediaArtworkCache {
    key: String,
    data_url: Option<String>,
    last_attempt: Option<Instant>,
}

impl SystemService {
    pub fn new(game_input_available: bool) -> Self {
        Self {
            previous_cpu: Mutex::new(None),
            media_artwork: Mutex::new(MediaArtworkCache::default()),
            brightness: BrightnessService::new(),
            audio_changes: AudioChangeSignal::new(),
            game_input_available,
        }
    }

    pub fn snapshot(&self) -> SystemSnapshot {
        let audio = master_audio_state().ok();
        let (audio_outputs, audio_output_id) = audio_output_devices().unwrap_or_default();
        let microphone = microphone_mute_state().ok();
        let brightness = self.brightness.current();
        let radios = radio_states().unwrap_or_default();
        let battery = power::battery_status().ok();
        let energy_saver_always_on = power::energy_saver_always_on().ok();
        let power_modes = power::power_preferences().ok();
        let (ac_power_mode, dc_power_mode) =
            power_modes.unwrap_or((PowerMode::Balanced, PowerMode::Balanced));
        let power_source = battery
            .map(|state| state.source)
            .unwrap_or(PowerSource::Unknown);
        let power_mode = match power_source {
            PowerSource::Battery => dc_power_mode,
            PowerSource::Ac | PowerSource::Unknown => ac_power_mode,
        };
        let battery_present = battery.is_some_and(|state| state.present);
        let media = media_state(&self.media_artwork).unwrap_or_default();

        SystemSnapshot {
            capabilities: Capabilities {
                audio: audio.is_some() || !audio_outputs.is_empty(),
                microphone: microphone.is_some(),
                brightness: brightness.is_some(),
                wifi: radios.wifi_available,
                bluetooth: radios.bluetooth_available,
                battery: battery_present,
                energy_saver: energy_saver_always_on.is_some(),
                power_modes: power_modes.is_some(),
                wifi_networks: radios.wifi_available,
                bluetooth_devices: radios.bluetooth_available,
                notifications: true,
                sleep: power::sleep_available(),
                hibernate: power::hibernate_available(),
                media: media.available,
                game_input: self.game_input_available,
            },
            volume: audio.map(|state| state.0).unwrap_or(0.0),
            muted: audio.map(|state| state.1).unwrap_or(false),
            microphone_muted: microphone.unwrap_or(false),
            brightness,
            wifi_enabled: radios.wifi_enabled,
            bluetooth_enabled: radios.bluetooth_enabled,
            airplane_mode_enabled: radios.any_available && !radios.any_enabled,
            power_mode,
            ac_power_mode,
            dc_power_mode,
            power_source,
            battery_percent: battery.and_then(|state| state.percent),
            battery_charging: battery.is_some_and(|state| state.charging),
            energy_saver_enabled: battery.is_some_and(|state| state.energy_saver_enabled),
            energy_saver_always_on: energy_saver_always_on.unwrap_or(false),
            battery_remaining_seconds: battery.and_then(|state| state.remaining_seconds),
            controller_connected: self.game_input_available && controller::connected(),
            audio_output_id,
            audio_outputs,
            telemetry: self.telemetry(),
            media,
        }
    }

    pub fn set_brightness(&self, value: f32) -> Result<(), String> {
        self.brightness.set(value)
    }

    /// The cached artwork data URL for `key` (from `MediaState::artwork_key`),
    /// or `None` once the track has changed.
    pub fn media_artwork(&self, key: &str) -> Option<String> {
        let cache = self.media_artwork.lock().ok()?;
        (cache.key == key).then(|| cache.data_url.clone()).flatten()
    }

    pub fn audio_generation(&self) -> u64 {
        self.audio_changes.generation()
    }

    pub fn wait_for_audio_change(&self, observed: u64, timeout: Duration) -> u64 {
        self.audio_changes.wait_for_change(observed, timeout)
    }

    fn telemetry(&self) -> Telemetry {
        let cpu_percent = cpu_times()
            .ok()
            .map(|current| {
                let mut previous = self.previous_cpu.lock().expect("CPU sample lock poisoned");
                let percent = previous.map(|old| cpu_percent(old, current)).unwrap_or(0.0);
                *previous = Some(current);
                percent
            })
            .unwrap_or(0.0);

        let (used, total, percent) = memory_state().unwrap_or((0.0, 0.0, 0.0));
        Telemetry {
            cpu_percent,
            gpu_percent: None,
            memory_percent: percent,
            memory_used_gb: used,
            memory_total_gb: total,
        }
    }
}

#[derive(Default)]
struct RadioStates {
    wifi_available: bool,
    wifi_enabled: bool,
    bluetooth_available: bool,
    bluetooth_enabled: bool,
    any_available: bool,
    any_enabled: bool,
}

pub fn set_master_volume(value: f32) -> Result<(), String> {
    let endpoint = audio_endpoint(eRender)?;
    unsafe {
        endpoint
            .SetMasterVolumeLevelScalar((value / 100.0).clamp(0.0, 1.0), std::ptr::null())
            .map_err(|error| error.to_string())
    }
}

pub fn set_master_mute(muted: bool) -> Result<(), String> {
    let endpoint = audio_endpoint(eRender)?;
    unsafe {
        endpoint
            .SetMute(muted, std::ptr::null())
            .map_err(|error| error.to_string())
    }
}

pub fn set_microphone_mute(muted: bool) -> Result<(), String> {
    let endpoint = audio_endpoint(eCapture)?;
    unsafe {
        endpoint
            .SetMute(muted, std::ptr::null())
            .map_err(|error| error.to_string())
    }
}

fn master_audio_state() -> Result<(f32, bool), String> {
    let endpoint = audio_endpoint(eRender)?;
    unsafe {
        let volume = endpoint
            .GetMasterVolumeLevelScalar()
            .map_err(|error| error.to_string())?
            * 100.0;
        let muted = endpoint
            .GetMute()
            .map_err(|error| error.to_string())?
            .as_bool();
        Ok((volume, muted))
    }
}

fn microphone_mute_state() -> Result<bool, String> {
    let endpoint = audio_endpoint(eCapture)?;
    unsafe {
        endpoint
            .GetMute()
            .map(|muted| muted.as_bool())
            .map_err(|error| error.to_string())
    }
}

fn audio_endpoint(
    flow: windows::Win32::Media::Audio::EDataFlow,
) -> Result<IAudioEndpointVolume, String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|error| error.to_string())?;
        let device = enumerator
            .GetDefaultAudioEndpoint(flow, eConsole)
            .map_err(|error| error.to_string())?;
        device
            .Activate(CLSCTX_ALL, None)
            .map_err(|error| error.to_string())
    }
}

fn audio_output_devices() -> Result<(Vec<AudioOutputDevice>, Option<String>), String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|error| error.to_string())?;
        let default_id = enumerator
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .ok()
            .and_then(|device| audio_device_id(&device).ok());
        let collection = enumerator
            .EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)
            .map_err(|error| error.to_string())?;
        let mut outputs =
            Vec::with_capacity(collection.GetCount().map_err(|error| error.to_string())? as usize);

        for index in 0..collection.GetCount().map_err(|error| error.to_string())? {
            let device = collection.Item(index).map_err(|error| error.to_string())?;
            let id = audio_device_id(&device)?;
            let name = audio_device_name(&device).unwrap_or_else(|_| id.clone());
            outputs.push(AudioOutputDevice { id, name });
        }

        outputs.sort_by(|left, right| {
            let left_default = Some(left.id.as_str()) == default_id.as_deref();
            let right_default = Some(right.id.as_str()) == default_id.as_deref();
            right_default
                .cmp(&left_default)
                .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
        });
        Ok((outputs, default_id))
    }
}

unsafe fn audio_device_id(device: &IMMDevice) -> Result<String, String> {
    unsafe {
        let value = device.GetId().map_err(|error| error.to_string())?;
        let result = value.to_string().map_err(|error| error.to_string());
        CoTaskMemFree(Some(value.as_ptr().cast()));
        result
    }
}

unsafe fn audio_device_name(device: &IMMDevice) -> Result<String, String> {
    unsafe {
        let store = device
            .OpenPropertyStore(STGM_READ)
            .map_err(|error| error.to_string())?;
        let property = store
            .GetValue(&PKEY_Device_FriendlyName)
            .map_err(|error| error.to_string())?;
        let value = PropVariantToStringAlloc(&property).map_err(|error| error.to_string())?;
        let result = value.to_string().map_err(|error| error.to_string());
        CoTaskMemFree(Some(value.as_ptr().cast()));
        result
    }
}

pub fn set_audio_output(device_id: &str) -> Result<(), String> {
    let (devices, _) = audio_output_devices()?;
    if !devices.iter().any(|device| device.id == device_id) {
        return Err("the selected audio output is unavailable".into());
    }

    let wide_id = device_id
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect::<Vec<_>>();
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        // Windows exposes endpoint enumeration publicly but has no public default-endpoint setter.
        let policy: IPolicyConfig = CoCreateInstance(&POLICY_CONFIG_CLIENT, None, CLSCTX_ALL)
            .map_err(|error| error.to_string())?;
        for role in [eConsole, eMultimedia, eCommunications] {
            policy.set_default_endpoint(PCWSTR(wide_id.as_ptr()), role)?;
        }
    }
    Ok(())
}

pub fn set_radio_enabled(kind: &str, enabled: bool) -> Result<(), String> {
    let requested_kind = match kind {
        "wifi" => RadioKind::WiFi,
        "bluetooth" => RadioKind::Bluetooth,
        _ => return Err("unknown radio kind".into()),
    };

    let operation = Radio::RequestAccessAsync().map_err(|error| error.to_string())?;
    let access = pollster::block_on(operation).map_err(|error| error.to_string())?;
    if access != RadioAccessStatus::Allowed {
        return Err("Windows denied radio control access".into());
    }

    let operation = Radio::GetRadiosAsync().map_err(|error| error.to_string())?;
    let radios = pollster::block_on(operation).map_err(|error| error.to_string())?;
    let target_state = if enabled {
        RadioState::On
    } else {
        RadioState::Off
    };
    let mut found = false;
    for index in 0..radios.Size().map_err(|error| error.to_string())? {
        let radio = radios.GetAt(index).map_err(|error| error.to_string())?;
        if radio.Kind().map_err(|error| error.to_string())? == requested_kind {
            found = true;
            let operation = radio
                .SetStateAsync(target_state)
                .map_err(|error| error.to_string())?;
            let status = pollster::block_on(operation).map_err(|error| error.to_string())?;
            if status != RadioAccessStatus::Allowed {
                return Err(format!("Windows rejected {kind} radio control"));
            }
        }
    }

    found
        .then_some(())
        .ok_or_else(|| format!("{kind} radio is unavailable"))
}

pub fn set_airplane_mode(enabled: bool) -> Result<(), String> {
    let operation = Radio::RequestAccessAsync().map_err(|error| error.to_string())?;
    let access = pollster::block_on(operation).map_err(|error| error.to_string())?;
    if access != RadioAccessStatus::Allowed {
        return Err("Windows denied radio control access".into());
    }

    let operation = Radio::GetRadiosAsync().map_err(|error| error.to_string())?;
    let radios = pollster::block_on(operation).map_err(|error| error.to_string())?;
    let target_state = if enabled {
        RadioState::Off
    } else {
        RadioState::On
    };
    let count = radios.Size().map_err(|error| error.to_string())?;
    if count == 0 {
        return Err("no controllable radios are available".into());
    }

    for index in 0..count {
        let radio = radios.GetAt(index).map_err(|error| error.to_string())?;
        let operation = radio
            .SetStateAsync(target_state)
            .map_err(|error| error.to_string())?;
        let status = pollster::block_on(operation).map_err(|error| error.to_string())?;
        if status != RadioAccessStatus::Allowed {
            return Err("Windows rejected the Airplane Mode change".into());
        }
    }
    Ok(())
}

fn radio_states() -> Result<RadioStates, String> {
    let operation = Radio::GetRadiosAsync().map_err(|error| error.to_string())?;
    let radios = pollster::block_on(operation).map_err(|error| error.to_string())?;
    let mut states = RadioStates::default();

    for index in 0..radios.Size().map_err(|error| error.to_string())? {
        let radio = radios.GetAt(index).map_err(|error| error.to_string())?;
        let enabled = radio.State().map_err(|error| error.to_string())? == RadioState::On;
        states.any_available = true;
        states.any_enabled |= enabled;
        match radio.Kind().map_err(|error| error.to_string())? {
            RadioKind::WiFi => {
                states.wifi_available = true;
                states.wifi_enabled |= enabled;
            }
            RadioKind::Bluetooth => {
                states.bluetooth_available = true;
                states.bluetooth_enabled |= enabled;
            }
            _ => {}
        }
    }
    Ok(states)
}

pub fn control_media(action: &str) -> Result<(), String> {
    let operation = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(|error| error.to_string())?;
    let manager = pollster::block_on(operation).map_err(|error| error.to_string())?;
    let session = manager
        .GetCurrentSession()
        .map_err(|error| error.to_string())?;
    let playback = session
        .GetPlaybackInfo()
        .map_err(|error| error.to_string())?;
    let controls = playback.Controls().map_err(|error| error.to_string())?;
    let source = session
        .SourceAppUserModelId()
        .map(|value| media_application_name(&value.to_string_lossy()))
        .unwrap_or_else(|_| "the active application".into());

    let operation = match action {
        "previous" => {
            if !controls
                .IsPreviousEnabled()
                .map_err(|error| error.to_string())?
            {
                return Err(format!("Previous track is unavailable from {source}"));
            }
            session.TrySkipPreviousAsync()
        }
        "toggle" => {
            let is_playing = playback
                .PlaybackStatus()
                .map_err(|error| error.to_string())?
                == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing;
            let direct_enabled = if is_playing {
                controls
                    .IsPauseEnabled()
                    .map_err(|error| error.to_string())?
            } else {
                controls
                    .IsPlayEnabled()
                    .map_err(|error| error.to_string())?
            };

            if direct_enabled {
                if is_playing {
                    session.TryPauseAsync()
                } else {
                    session.TryPlayAsync()
                }
            } else if controls
                .IsPlayPauseToggleEnabled()
                .map_err(|error| error.to_string())?
            {
                session.TryTogglePlayPauseAsync()
            } else {
                return Err(format!("Play/pause is unavailable from {source}"));
            }
        }
        "next" => {
            if !controls
                .IsNextEnabled()
                .map_err(|error| error.to_string())?
            {
                return Err(format!("Next track is unavailable from {source}"));
            }
            session.TrySkipNextAsync()
        }
        _ => return Err("unknown media action".into()),
    }
    .map_err(|error| error.to_string())?;

    pollster::block_on(operation)
        .map_err(|error| error.to_string())?
        .then_some(())
        .ok_or_else(|| format!("{source} rejected the media command"))
}

pub fn seek_media(position_seconds: f64) -> Result<(), String> {
    if !position_seconds.is_finite() {
        return Err("media position must be a finite number".into());
    }

    let operation = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(|error| error.to_string())?;
    let manager = pollster::block_on(operation).map_err(|error| error.to_string())?;
    let session = manager
        .GetCurrentSession()
        .map_err(|error| error.to_string())?;
    let controls = session
        .GetPlaybackInfo()
        .and_then(|playback| playback.Controls())
        .map_err(|error| error.to_string())?;
    if !controls
        .IsPlaybackPositionEnabled()
        .map_err(|error| error.to_string())?
    {
        return Err("the active media session does not support seeking".into());
    }

    let duration_ticks = session
        .GetTimelineProperties()
        .and_then(|timeline| timeline.EndTime())
        .map_err(|error| error.to_string())?
        .Duration
        .max(0);
    let position_ticks = (position_seconds.max(0.0) * 10_000_000.0)
        .round()
        .clamp(0.0, duration_ticks as f64) as i64;
    let operation = session
        .TryChangePlaybackPositionAsync(position_ticks)
        .map_err(|error| error.to_string())?;

    pollster::block_on(operation)
        .map_err(|error| error.to_string())?
        .then_some(())
        .ok_or_else(|| "the active media session rejected the seek command".into())
}

fn media_state(artwork_cache: &Mutex<MediaArtworkCache>) -> Result<MediaState, String> {
    let operation = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(|error| error.to_string())?;
    let manager = pollster::block_on(operation).map_err(|error| error.to_string())?;
    let session = manager
        .GetCurrentSession()
        .map_err(|error| error.to_string())?;
    let operation = session
        .TryGetMediaPropertiesAsync()
        .map_err(|error| error.to_string())?;
    let properties = pollster::block_on(operation).map_err(|error| error.to_string())?;
    let playback = session
        .GetPlaybackInfo()
        .map_err(|error| error.to_string())?;
    let timeline = session
        .GetTimelineProperties()
        .map_err(|error| error.to_string())?;
    let controls = playback.Controls().map_err(|error| error.to_string())?;
    let application_name = session
        .SourceAppUserModelId()
        .map(|value| media_application_name(&value.to_string_lossy()))
        .unwrap_or_else(|_| "Unknown application".into());

    let position = timeline
        .Position()
        .map_err(|error| error.to_string())?
        .Duration as f64
        / 10_000_000.0;
    let duration = timeline
        .EndTime()
        .map_err(|error| error.to_string())?
        .Duration as f64
        / 10_000_000.0;
    let title = clean_media_text(properties.Title())
        .or_else(|| clean_media_text(properties.Subtitle()))
        .unwrap_or_else(|| "Untitled media".into());
    let artist = clean_media_text(properties.Artist())
        .or_else(|| clean_media_text(properties.AlbumArtist()))
        .unwrap_or_else(|| "Unknown artist".into());
    let album = clean_media_text(properties.AlbumTitle()).unwrap_or_default();
    let can_toggle = controls.IsPlayPauseToggleEnabled().unwrap_or(false);
    let can_play = controls.IsPlayEnabled().unwrap_or(false) || can_toggle;
    let can_pause = controls.IsPauseEnabled().unwrap_or(false) || can_toggle;
    let can_previous = controls.IsPreviousEnabled().unwrap_or(false);
    let can_next = controls.IsNextEnabled().unwrap_or(false);
    let can_seek = controls.IsPlaybackPositionEnabled().unwrap_or(false) && duration > 0.0;
    let status_message = if !can_play && !can_pause && !can_previous && !can_next {
        format!("Playback controls are unavailable from {application_name}.")
    } else if !can_seek {
        format!("Seeking is unavailable from {application_name}.")
    } else {
        String::new()
    };
    let artwork_key = format!(
        "{}:{}:{}:{}:{}:{}:{}:{}",
        application_name.len(),
        application_name,
        title.len(),
        title,
        artist.len(),
        artist,
        album.len(),
        album
    );
    let has_artwork = cache_media_artwork(artwork_cache, &artwork_key, &properties);

    Ok(MediaState {
        available: true,
        application_name,
        title,
        artist,
        album,
        is_playing: playback
            .PlaybackStatus()
            .map_err(|error| error.to_string())?
            == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing,
        can_play,
        can_pause,
        can_previous,
        can_next,
        can_seek,
        status_message,
        position_seconds: position.max(0.0),
        duration_seconds: duration.max(0.0),
        artwork_key: has_artwork.then_some(artwork_key),
    })
}

fn media_application_name(source_app_id: &str) -> String {
    let package_name = source_app_id
        .trim()
        .split('!')
        .next()
        .unwrap_or(source_app_id)
        .split('_')
        .next()
        .unwrap_or(source_app_id);
    let executable_name = package_name
        .strip_suffix(".exe")
        .or_else(|| package_name.strip_suffix(".EXE"))
        .unwrap_or(package_name);
    let identifier = executable_name
        .rsplit(['\\', '/', '.'])
        .next()
        .unwrap_or(executable_name);

    let mut friendly = String::with_capacity(identifier.len() + 4);
    let mut previous_was_lowercase = false;
    for character in identifier.chars() {
        if character.is_uppercase() && previous_was_lowercase {
            friendly.push(' ');
        }
        friendly.push(character);
        previous_was_lowercase = character.is_lowercase();
    }

    let mut characters = friendly.chars();
    let Some(first) = characters.next() else {
        return "Unknown application".into();
    };
    first.to_uppercase().chain(characters).collect()
}

fn clean_media_text(value: windows::core::Result<windows::core::HSTRING>) -> Option<String> {
    value
        .ok()
        .map(|text| text.to_string_lossy().trim().to_owned())
        .filter(|text| !text.is_empty())
}

/// Loads the current track's artwork into the cache (retrying a failed read
/// every 2 s) and reports whether it is available. The image is served
/// separately by `SystemService::media_artwork`.
fn cache_media_artwork(
    cache: &Mutex<MediaArtworkCache>,
    key: &str,
    properties: &GlobalSystemMediaTransportControlsSessionMediaProperties,
) -> bool {
    const RETRY_DELAY: Duration = Duration::from_secs(2);

    let Ok(mut cache) = cache.lock() else {
        return false;
    };
    if cache.key != key {
        cache.key = key.to_owned();
        cache.data_url = None;
        cache.last_attempt = None;
    }

    let now = Instant::now();
    let retry_due = cache
        .last_attempt
        .is_none_or(|attempt| now.saturating_duration_since(attempt) >= RETRY_DELAY);
    if cache.data_url.is_none() && retry_due {
        cache.last_attempt = Some(now);
        cache.data_url = read_media_thumbnail(properties).ok().flatten();
    }
    cache.data_url.is_some()
}

fn read_media_thumbnail(
    properties: &GlobalSystemMediaTransportControlsSessionMediaProperties,
) -> Result<Option<String>, String> {
    const MAX_ARTWORK_BYTES: u64 = 4 * 1024 * 1024;

    let reference = properties.Thumbnail().map_err(|error| error.to_string())?;
    let operation = reference
        .OpenReadAsync()
        .map_err(|error| error.to_string())?;
    let stream = pollster::block_on(operation).map_err(|error| error.to_string())?;
    let size = stream.Size().map_err(|error| error.to_string())?;
    if size == 0 || size > MAX_ARTWORK_BYTES {
        return Ok(None);
    }

    let input = stream
        .GetInputStreamAt(0)
        .map_err(|error| error.to_string())?;
    let reader = DataReader::CreateDataReader(&input).map_err(|error| error.to_string())?;
    let operation = reader
        .LoadAsync(size as u32)
        .map_err(|error| error.to_string())?;
    let loaded = pollster::block_on(operation).map_err(|error| error.to_string())?;
    if loaded == 0 {
        return Ok(None);
    }

    let mut bytes = vec![0; loaded as usize];
    reader
        .ReadBytes(&mut bytes)
        .map_err(|error| error.to_string())?;
    let Some(mime) = image_mime(&bytes) else {
        return Ok(None);
    };

    Ok(Some(format!(
        "data:{mime};base64,{}",
        STANDARD.encode(bytes)
    )))
}

fn image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        Some("image/jpeg")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("image/gif")
    } else if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else if bytes.starts_with(b"BM") {
        Some("image/bmp")
    } else {
        None
    }
}

pub fn open_windows_settings(page: &str) -> Result<(), String> {
    let uri = match page {
        "wifi" => "ms-settings:network-wifi",
        "bluetooth" => "ms-settings:bluetooth",
        "sound" => "ms-settings:sound",
        "display" => "ms-settings:display",
        "battery-saver" => "ms-settings:batterysaver",
        "notifications" => "ms-settings:notifications",
        _ => return Err("unknown Windows Settings page".into()),
    };
    hidden_command("explorer.exe")
        .arg(uri)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

fn clear_game_bar_backup(backup: &mut SystemBackup) {
    backup.game_bar_backup_captured = false;
    backup.game_bar_guide_value = None;
}

pub fn configure_game_bar(disable_guide: bool, store: &SettingsStore) -> Result<bool, String> {
    let mut backup = store.load_backup();
    if disable_guide {
        if !backup.game_bar_backup_captured {
            backup.game_bar_guide_value = read_registry_dword(GAME_BAR_KEY, GAME_BAR_GUIDE_VALUE);
            backup.game_bar_backup_captured = true;
            store
                .save_backup(&backup)
                .map_err(|error| error.to_string())?;
        }
        write_registry_dword(GAME_BAR_KEY, GAME_BAR_GUIDE_VALUE, 0)?;
    } else {
        write_registry_dword(GAME_BAR_KEY, GAME_BAR_GUIDE_VALUE, 1)?;
        clear_game_bar_backup(&mut backup);
        store
            .save_backup(&backup)
            .map_err(|error| error.to_string())?;
    }
    Ok(read_registry_dword(GAME_BAR_KEY, GAME_BAR_GUIDE_VALUE).unwrap_or(1) == 0)
}

pub fn restore_game_bar_binding(store: &SettingsStore) -> Result<(), String> {
    let mut backup = store.load_backup();
    if !backup.game_bar_backup_captured {
        return Ok(());
    }

    match backup.game_bar_guide_value {
        Some(value) => write_registry_dword(GAME_BAR_KEY, GAME_BAR_GUIDE_VALUE, value)?,
        None => delete_registry_value(GAME_BAR_KEY, GAME_BAR_GUIDE_VALUE)?,
    }
    clear_game_bar_backup(&mut backup);
    store
        .save_backup(&backup)
        .map_err(|error| error.to_string())
}

fn cpu_times() -> Result<CpuTimes, String> {
    let mut idle = FILETIME::default();
    let mut kernel = FILETIME::default();
    let mut user = FILETIME::default();
    unsafe {
        GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user))
            .map_err(|error| error.to_string())?;
    }
    Ok(CpuTimes {
        idle: filetime_to_u64(idle),
        kernel: filetime_to_u64(kernel),
        user: filetime_to_u64(user),
    })
}

fn filetime_to_u64(value: FILETIME) -> u64 {
    ((value.dwHighDateTime as u64) << 32) | value.dwLowDateTime as u64
}

fn cpu_percent(previous: CpuTimes, current: CpuTimes) -> f32 {
    let idle = current.idle.saturating_sub(previous.idle);
    let kernel = current.kernel.saturating_sub(previous.kernel);
    let user = current.user.saturating_sub(previous.user);
    let total = kernel.saturating_add(user);
    if total == 0 {
        0.0
    } else {
        ((total.saturating_sub(idle)) as f64 * 100.0 / total as f64) as f32
    }
}

fn memory_state() -> Result<(f64, f64, f32), String> {
    let mut status = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    unsafe {
        GlobalMemoryStatusEx(&mut status).map_err(|error| error.to_string())?;
    }
    let total = status.ullTotalPhys as f64 / 1_073_741_824.0;
    let available = status.ullAvailPhys as f64 / 1_073_741_824.0;
    Ok((total - available, total, status.dwMemoryLoad as f32))
}

/// Reads a REG_DWORD under HKEY_CURRENT_USER; `None` when the value is missing.
fn read_registry_dword(key: PCWSTR, value: PCWSTR) -> Option<u32> {
    let mut data = 0u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            key,
            value,
            RRF_RT_REG_DWORD,
            None,
            Some((&mut data as *mut u32).cast()),
            Some(&mut size),
        )
    };
    (status == ERROR_SUCCESS).then_some(data)
}

/// Writes a REG_DWORD under HKEY_CURRENT_USER, creating the key if needed.
fn write_registry_dword(key: PCWSTR, value: PCWSTR, data: u32) -> Result<(), String> {
    let status = unsafe {
        RegSetKeyValueW(
            HKEY_CURRENT_USER,
            key,
            value,
            REG_DWORD.0,
            Some((&data as *const u32).cast()),
            std::mem::size_of::<u32>() as u32,
        )
    };
    (status == ERROR_SUCCESS).then_some(()).ok_or_else(|| {
        format!("could not update the Xbox Game Bar controller binding (error {})", status.0)
    })
}

/// Deletes a value under HKEY_CURRENT_USER; a value that is already absent counts as deleted.
fn delete_registry_value(key: PCWSTR, value: PCWSTR) -> Result<(), String> {
    let status = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, key, value) };
    if status == ERROR_SUCCESS || status == ERROR_FILE_NOT_FOUND {
        Ok(())
    } else {
        Err(format!("could not restore the Xbox Game Bar controller binding (error {})", status.0))
    }
}

fn hidden_command(program: &str) -> Command {
    let mut command = Command::new(program);
    use std::os::windows::process::CommandExt;
    command.creation_flags(CREATE_NO_WINDOW);
    command
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_dword_round_trip() {
        // Scratch key under HKCU, deleted afterwards (it never has subkeys).
        const KEY: PCWSTR = w!("Software\\QuickbarHorizonRegistryTest");
        const VALUE: PCWSTR = w!("RoundTrip");
        struct Cleanup;
        impl Drop for Cleanup {
            fn drop(&mut self) {
                let _ = unsafe { windows::Win32::System::Registry::RegDeleteKeyW(HKEY_CURRENT_USER, KEY) };
            }
        }
        let _cleanup = Cleanup;

        assert_eq!(read_registry_dword(KEY, VALUE), None);
        write_registry_dword(KEY, VALUE, 0).expect("write 0");
        assert_eq!(read_registry_dword(KEY, VALUE), Some(0));
        write_registry_dword(KEY, VALUE, 1).expect("write 1");
        assert_eq!(read_registry_dword(KEY, VALUE), Some(1));
        delete_registry_value(KEY, VALUE).expect("delete");
        assert_eq!(read_registry_dword(KEY, VALUE), None);
        delete_registry_value(KEY, VALUE).expect("deleting a missing value succeeds");
    }

    #[test]
    fn cpu_usage_uses_kernel_and_user_deltas() {
        let previous = CpuTimes {
            idle: 100,
            kernel: 200,
            user: 100,
        };
        let current = CpuTimes {
            idle: 150,
            kernel: 300,
            user: 200,
        };
        assert_eq!(cpu_percent(previous, current), 75.0);
    }

    #[test]
    fn clearing_game_bar_backup_preserves_energy_saver_backup() {
        let mut backup = SystemBackup {
            game_bar_backup_captured: true,
            game_bar_guide_value: Some(1),
            energy_saver_backup_captured: true,
            energy_saver_ac_threshold: Some(70),
            energy_saver_dc_threshold: Some(30),
        };

        clear_game_bar_backup(&mut backup);

        assert!(!backup.game_bar_backup_captured);
        assert_eq!(backup.game_bar_guide_value, None);
        assert!(backup.energy_saver_backup_captured);
        assert_eq!(backup.energy_saver_ac_threshold, Some(70));
        assert_eq!(backup.energy_saver_dc_threshold, Some(30));
    }

    #[test]
    fn artwork_mime_detection_accepts_supported_formats() {
        assert_eq!(image_mime(b"\x89PNG\r\n\x1a\nrest"), Some("image/png"));
        assert_eq!(image_mime(b"\xff\xd8\xffrest"), Some("image/jpeg"));
        assert_eq!(image_mime(b"GIF89arest"), Some("image/gif"));
        assert_eq!(image_mime(b"RIFF1234WEBPrest"), Some("image/webp"));
        assert_eq!(image_mime(b"BMrest"), Some("image/bmp"));
        assert_eq!(image_mime(b"not an image"), None);
    }

    #[test]
    fn media_application_names_are_human_readable() {
        assert_eq!(media_application_name("foobar2000.exe"), "Foobar2000");
        assert_eq!(
            media_application_name("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"),
            "Spotify Music"
        );
        assert_eq!(
            media_application_name(r"C:\Program Files\Helium\Helium.exe"),
            "Helium"
        );
    }
}
