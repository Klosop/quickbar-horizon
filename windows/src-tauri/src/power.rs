use std::process::Command;

use windows::{
    Win32::System::{
        Power::{
            GetSystemPowerStatus, IsPwrHibernateAllowed, IsPwrSuspendAllowed, SYSTEM_POWER_STATUS,
            SetSuspendState,
        },
        Shutdown::LockWorkStation,
    },
    core::GUID,
};

use crate::types::{PowerMode, PowerSource};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const MODE_EFFICIENCY: GUID = GUID::from_u128(0x961cc777_2547_4f9d_8174_7d86181b8a7a);
const MODE_BALANCED: GUID = GUID::from_u128(0);
const MODE_PERFORMANCE: GUID = GUID::from_u128(0xded574b5_45a0_4f42_8737_46345c09c238);

#[link(name = "PowrProf")]
unsafe extern "system" {
    fn PowerGetUserConfiguredACPowerMode(mode: *mut GUID) -> u32;
    fn PowerGetUserConfiguredDCPowerMode(mode: *mut GUID) -> u32;
    fn PowerSetUserConfiguredACPowerMode(mode: *const GUID) -> u32;
    fn PowerSetUserConfiguredDCPowerMode(mode: *const GUID) -> u32;
}

#[derive(Debug, Clone, Copy)]
pub struct BatteryStatus {
    pub present: bool,
    pub percent: Option<f32>,
    pub charging: bool,
    pub energy_saver_enabled: bool,
    pub remaining_seconds: Option<u32>,
    pub source: PowerSource,
}

pub fn power_preferences() -> Result<(PowerMode, PowerMode), String> {
    let mut ac = GUID::zeroed();
    let mut dc = GUID::zeroed();
    let (ac_status, dc_status) = unsafe {
        (
            PowerGetUserConfiguredACPowerMode(&mut ac),
            PowerGetUserConfiguredDCPowerMode(&mut dc),
        )
    };
    if ac_status != 0 || dc_status != 0 {
        return Err(format!(
            "Windows power mode API is unavailable (AC: {ac_status}, DC: {dc_status})"
        ));
    }
    Ok((mode_from_guid(ac), mode_from_guid(dc)))
}

pub fn set_power_mode(source: &str, mode: PowerMode) -> Result<(), String> {
    let guid = guid_from_mode(mode);
    let status = unsafe {
        match source {
            "ac" => PowerSetUserConfiguredACPowerMode(&guid),
            "battery" | "dc" => PowerSetUserConfiguredDCPowerMode(&guid),
            _ => return Err("unknown power source".into()),
        }
    };
    if status == 0 {
        Ok(())
    } else {
        Err(format!(
            "Windows rejected the requested power mode ({status})"
        ))
    }
}

pub fn energy_saver_always_on() -> Result<bool, String> {
    Err("Windows does not expose a silent Energy Saver setter".into())
}

pub fn set_energy_saver_always_on(_enabled: bool) -> Result<(), String> {
    Err("Always use Energy Saver is unavailable without Windows UI automation".into())
}

pub fn battery_status() -> Result<BatteryStatus, String> {
    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe {
        GetSystemPowerStatus(&mut status).map_err(|error| error.to_string())?;
    }

    let present = status.BatteryFlag != 128 && status.BatteryLifePercent != 255;
    let source = match status.ACLineStatus {
        0 => PowerSource::Battery,
        1 => PowerSource::Ac,
        _ => PowerSource::Unknown,
    };
    Ok(BatteryStatus {
        present,
        percent: present.then_some(status.BatteryLifePercent as f32),
        charging: present && status.BatteryFlag & 8 != 0,
        energy_saver_enabled: status.SystemStatusFlag != 0,
        remaining_seconds: (present && status.BatteryLifeTime != u32::MAX)
            .then_some(status.BatteryLifeTime),
        source,
    })
}

pub fn sleep_available() -> bool {
    unsafe { IsPwrSuspendAllowed() }
}

pub fn hibernate_available() -> bool {
    unsafe { IsPwrHibernateAllowed() }
}

pub fn perform_system_action(action: &str) -> Result<(), String> {
    match action {
        "lock" => unsafe { LockWorkStation().map_err(|error| error.to_string()) },
        "sleep" => suspend(false),
        "hibernate" => suspend(true),
        "restart" => run_shutdown(&["/r", "/t", "0"]),
        "shutdown" => run_shutdown(&["/s", "/t", "0"]),
        _ => Err("unknown system power action".into()),
    }
}

pub fn open_onscreen_keyboard() -> Result<(), String> {
    hidden_command("osk.exe").spawn().map(|_| ()).or_else(|_| {
        let tab_tip = std::env::var("CommonProgramFiles")
            .map(|root| format!(r"{root}\microsoft shared\ink\TabTip.exe"))
            .map_err(|error| error.to_string())?;
        hidden_command(&tab_tip)
            .spawn()
            .map(|_| ())
            .map_err(|error| error.to_string())
    })
}

fn suspend(hibernate: bool) -> Result<(), String> {
    let result = unsafe { SetSuspendState(hibernate, false, false) };
    if result {
        Ok(())
    } else {
        Err(format!(
            "Windows could not enter {}",
            if hibernate { "hibernate" } else { "sleep" }
        ))
    }
}

fn run_shutdown(arguments: &[&str]) -> Result<(), String> {
    let status = hidden_command("shutdown.exe")
        .args(arguments)
        .status()
        .map_err(|error| error.to_string())?;
    status
        .success()
        .then_some(())
        .ok_or_else(|| "Windows rejected the system power action".into())
}

fn guid_from_mode(mode: PowerMode) -> GUID {
    match mode {
        PowerMode::Efficiency => MODE_EFFICIENCY,
        PowerMode::Balanced => MODE_BALANCED,
        PowerMode::Performance => MODE_PERFORMANCE,
    }
}

fn mode_from_guid(guid: GUID) -> PowerMode {
    if guid == MODE_EFFICIENCY {
        PowerMode::Efficiency
    } else if guid == MODE_PERFORMANCE {
        PowerMode::Performance
    } else {
        PowerMode::Balanced
    }
}

fn hidden_command(program: &str) -> Command {
    use std::os::windows::process::CommandExt;
    let mut command = Command::new(program);
    command.creation_flags(CREATE_NO_WINDOW);
    command
}

#[cfg(test)]
mod tests {
    use super::{guid_from_mode, mode_from_guid};
    use crate::types::PowerMode;

    #[test]
    fn power_mode_guids_round_trip() {
        for mode in [
            PowerMode::Efficiency,
            PowerMode::Balanced,
            PowerMode::Performance,
        ] {
            assert_eq!(mode_from_guid(guid_from_mode(mode)), mode);
        }
    }
}
