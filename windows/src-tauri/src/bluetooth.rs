use std::collections::HashMap;

use windows::Devices::{
    Bluetooth::{BluetoothConnectionStatus, BluetoothDevice, BluetoothLEDevice},
    Enumeration::DeviceInformation,
};

use crate::types::BluetoothDeviceInfo;

pub fn paired_devices() -> Result<Vec<BluetoothDeviceInfo>, String> {
    let mut devices = HashMap::<String, BluetoothDeviceInfo>::new();

    let classic_selector = BluetoothDevice::GetDeviceSelectorFromPairingState(true)
        .map_err(|error| error.to_string())?;
    let classic_operation = DeviceInformation::FindAllAsyncAqsFilter(&classic_selector)
        .map_err(|error| error.to_string())?;
    let classic = pollster::block_on(classic_operation).map_err(|error| error.to_string())?;
    for index in 0..classic.Size().map_err(|error| error.to_string())? {
        let information = classic.GetAt(index).map_err(|error| error.to_string())?;
        let id = information.Id().map_err(|error| error.to_string())?;
        let name = information.Name().map_err(|error| error.to_string())?;
        let connected = BluetoothDevice::FromIdAsync(&id)
            .ok()
            .and_then(|operation| pollster::block_on(operation).ok())
            .and_then(|device| device.ConnectionStatus().ok())
            .is_some_and(|status| status == BluetoothConnectionStatus::Connected);
        let id = id.to_string();
        devices.insert(
            id.clone(),
            BluetoothDeviceInfo {
                id,
                name: display_name(name.to_string()),
                connected,
                low_energy: false,
            },
        );
    }

    let le_selector = BluetoothLEDevice::GetDeviceSelectorFromPairingState(true)
        .map_err(|error| error.to_string())?;
    let le_operation = DeviceInformation::FindAllAsyncAqsFilter(&le_selector)
        .map_err(|error| error.to_string())?;
    let low_energy = pollster::block_on(le_operation).map_err(|error| error.to_string())?;
    for index in 0..low_energy.Size().map_err(|error| error.to_string())? {
        let information = low_energy.GetAt(index).map_err(|error| error.to_string())?;
        let id = information.Id().map_err(|error| error.to_string())?;
        let name = information.Name().map_err(|error| error.to_string())?;
        let connected = BluetoothLEDevice::FromIdAsync(&id)
            .ok()
            .and_then(|operation| pollster::block_on(operation).ok())
            .and_then(|device| device.ConnectionStatus().ok())
            .is_some_and(|status| status == BluetoothConnectionStatus::Connected);
        let id = id.to_string();
        devices
            .entry(id.clone())
            .and_modify(|device| {
                device.connected |= connected;
                device.low_energy = true;
            })
            .or_insert_with(|| BluetoothDeviceInfo {
                id,
                name: display_name(name.to_string()),
                connected,
                low_energy: true,
            });
    }

    let mut result = devices.into_values().collect::<Vec<_>>();
    result.sort_by(|left, right| {
        right
            .connected
            .cmp(&left.connected)
            .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
    });
    Ok(result)
}

fn display_name(name: String) -> String {
    if name.trim().is_empty() {
        "Unnamed Bluetooth device".into()
    } else {
        name
    }
}
