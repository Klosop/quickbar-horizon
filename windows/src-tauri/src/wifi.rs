use std::{collections::HashMap, ffi::c_void, ptr, slice};

use windows::core::{GUID, PCWSTR};

use crate::types::WifiNetwork;

const WLAN_CLIENT_VERSION_LONGHORN: u32 = 2;
const WLAN_AVAILABLE_NETWORK_CONNECTED: u32 = 1;
const WLAN_AVAILABLE_NETWORK_HAS_PROFILE: u32 = 2;
const WLAN_CONNECTION_MODE_PROFILE: i32 = 0;
const DOT11_BSS_TYPE_ANY: i32 = 3;

type WlanHandle = *mut c_void;

#[repr(C)]
struct WlanInterfaceInfo {
    interface_guid: GUID,
    description: [u16; 256],
    state: i32,
}

#[repr(C)]
struct WlanInterfaceInfoList {
    item_count: u32,
    current_index: u32,
    items: [WlanInterfaceInfo; 1],
}

#[repr(C)]
struct Dot11Ssid {
    length: u32,
    bytes: [u8; 32],
}

#[repr(C)]
struct WlanAvailableNetwork {
    profile_name: [u16; 256],
    ssid: Dot11Ssid,
    bss_type: i32,
    bssid_count: u32,
    connectable: i32,
    not_connectable_reason: u32,
    phy_type_count: u32,
    phy_types: [i32; 8],
    more_phy_types: i32,
    signal_quality: u32,
    security_enabled: i32,
    default_auth_algorithm: i32,
    default_cipher_algorithm: i32,
    flags: u32,
    reserved: u32,
}

#[repr(C)]
struct WlanAvailableNetworkList {
    item_count: u32,
    current_index: u32,
    items: [WlanAvailableNetwork; 1],
}

#[repr(C)]
struct WlanConnectionParameters {
    mode: i32,
    profile: PCWSTR,
    ssid: *mut Dot11Ssid,
    desired_bssid_list: *mut c_void,
    bss_type: i32,
    flags: u32,
}

#[link(name = "Wlanapi")]
unsafe extern "system" {
    fn WlanOpenHandle(
        client_version: u32,
        reserved: *mut c_void,
        negotiated_version: *mut u32,
        client_handle: *mut WlanHandle,
    ) -> u32;
    fn WlanCloseHandle(client_handle: WlanHandle, reserved: *mut c_void) -> u32;
    fn WlanEnumInterfaces(
        client_handle: WlanHandle,
        reserved: *mut c_void,
        interface_list: *mut *mut WlanInterfaceInfoList,
    ) -> u32;
    fn WlanGetAvailableNetworkList(
        client_handle: WlanHandle,
        interface_guid: *const GUID,
        flags: u32,
        reserved: *mut c_void,
        available_network_list: *mut *mut WlanAvailableNetworkList,
    ) -> u32;
    fn WlanScan(
        client_handle: WlanHandle,
        interface_guid: *const GUID,
        ssid: *const Dot11Ssid,
        information_element_data: *const c_void,
        reserved: *mut c_void,
    ) -> u32;
    fn WlanConnect(
        client_handle: WlanHandle,
        interface_guid: *const GUID,
        connection_parameters: *const WlanConnectionParameters,
        reserved: *mut c_void,
    ) -> u32;
    fn WlanDisconnect(
        client_handle: WlanHandle,
        interface_guid: *const GUID,
        reserved: *mut c_void,
    ) -> u32;
    fn WlanFreeMemory(memory: *mut c_void);
}

struct Client(WlanHandle);

impl Client {
    fn open() -> Result<Self, String> {
        let mut version = 0;
        let mut handle = ptr::null_mut();
        let status = unsafe {
            WlanOpenHandle(
                WLAN_CLIENT_VERSION_LONGHORN,
                ptr::null_mut(),
                &mut version,
                &mut handle,
            )
        };
        check(status, "open the Windows WLAN client")?;
        Ok(Self(handle))
    }

    fn interfaces(&self) -> Result<OwnedWlanList<WlanInterfaceInfoList>, String> {
        let mut list = ptr::null_mut();
        let status = unsafe { WlanEnumInterfaces(self.0, ptr::null_mut(), &mut list) };
        check(status, "enumerate Wi-Fi adapters")?;
        OwnedWlanList::new(list)
    }
}

impl Drop for Client {
    fn drop(&mut self) {
        unsafe {
            WlanCloseHandle(self.0, ptr::null_mut());
        }
    }
}

struct OwnedWlanList<T>(*mut T);

impl<T> OwnedWlanList<T> {
    fn new(pointer: *mut T) -> Result<Self, String> {
        if pointer.is_null() {
            Err("Windows returned an empty WLAN result".into())
        } else {
            Ok(Self(pointer))
        }
    }

    fn as_ref(&self) -> &T {
        unsafe { &*self.0 }
    }
}

impl<T> Drop for OwnedWlanList<T> {
    fn drop(&mut self) {
        unsafe {
            WlanFreeMemory(self.0.cast());
        }
    }
}

pub fn scan() -> Result<(), String> {
    let client = Client::open()?;
    let interfaces = client.interfaces()?;
    for interface in interface_items(interfaces.as_ref()) {
        let status = unsafe {
            WlanScan(
                client.0,
                &interface.interface_guid,
                ptr::null(),
                ptr::null(),
                ptr::null_mut(),
            )
        };
        check(status, "scan for Wi-Fi networks")?;
    }
    Ok(())
}

pub fn networks() -> Result<Vec<WifiNetwork>, String> {
    let client = Client::open()?;
    let interfaces = client.interfaces()?;
    let mut by_ssid = HashMap::<String, WifiNetwork>::new();

    for interface in interface_items(interfaces.as_ref()) {
        let mut list = ptr::null_mut();
        let status = unsafe {
            WlanGetAvailableNetworkList(
                client.0,
                &interface.interface_guid,
                0,
                ptr::null_mut(),
                &mut list,
            )
        };
        if status != 0 {
            continue;
        }
        let list = OwnedWlanList::new(list)?;
        for network in network_items(list.as_ref()) {
            let ssid = ssid_text(&network.ssid);
            if ssid.is_empty() {
                continue;
            }
            let candidate = WifiNetwork {
                ssid: ssid.clone(),
                profile_name: wide_text(&network.profile_name),
                signal_quality: network.signal_quality.min(100),
                connected: network.flags & WLAN_AVAILABLE_NETWORK_CONNECTED != 0,
                saved: network.flags & WLAN_AVAILABLE_NETWORK_HAS_PROFILE != 0,
                secured: network.security_enabled != 0,
                connectable: network.connectable != 0,
            };
            let replace = by_ssid
                .get(&ssid)
                .is_none_or(|current| rank(&candidate) > rank(current));
            if replace {
                by_ssid.insert(ssid, candidate);
            }
        }
    }

    let mut result = by_ssid.into_values().collect::<Vec<_>>();
    result.sort_by(|left, right| rank(right).cmp(&rank(left)));
    Ok(result)
}

pub fn connect(profile_name: &str) -> Result<(), String> {
    if profile_name.trim().is_empty() {
        return Err("This network has no saved Windows profile".into());
    }

    let client = Client::open()?;
    let interfaces = client.interfaces()?;
    let wide_profile = profile_name
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect::<Vec<_>>();

    for interface in interface_items(interfaces.as_ref()) {
        let mut list = ptr::null_mut();
        let status = unsafe {
            WlanGetAvailableNetworkList(
                client.0,
                &interface.interface_guid,
                0,
                ptr::null_mut(),
                &mut list,
            )
        };
        if status != 0 {
            continue;
        }
        let list = OwnedWlanList::new(list)?;
        let profile_exists = network_items(list.as_ref())
            .iter()
            .any(|network| wide_text(&network.profile_name) == profile_name);
        if !profile_exists {
            continue;
        }

        let parameters = WlanConnectionParameters {
            mode: WLAN_CONNECTION_MODE_PROFILE,
            profile: PCWSTR(wide_profile.as_ptr()),
            ssid: ptr::null_mut(),
            desired_bssid_list: ptr::null_mut(),
            bss_type: DOT11_BSS_TYPE_ANY,
            flags: 0,
        };
        let status = unsafe {
            WlanConnect(
                client.0,
                &interface.interface_guid,
                &parameters,
                ptr::null_mut(),
            )
        };
        return check(status, "connect to the saved Wi-Fi network");
    }

    Err("The saved Wi-Fi profile is not available on an active adapter".into())
}

pub fn disconnect() -> Result<(), String> {
    let client = Client::open()?;
    let interfaces = client.interfaces()?;
    let mut succeeded = false;
    for interface in interface_items(interfaces.as_ref()) {
        let status =
            unsafe { WlanDisconnect(client.0, &interface.interface_guid, ptr::null_mut()) };
        succeeded |= status == 0;
    }
    succeeded
        .then_some(())
        .ok_or_else(|| "Windows could not disconnect Wi-Fi".into())
}

fn interface_items(list: &WlanInterfaceInfoList) -> &[WlanInterfaceInfo] {
    unsafe { slice::from_raw_parts(list.items.as_ptr(), list.item_count as usize) }
}

fn network_items(list: &WlanAvailableNetworkList) -> &[WlanAvailableNetwork] {
    unsafe { slice::from_raw_parts(list.items.as_ptr(), list.item_count as usize) }
}

fn wide_text(buffer: &[u16]) -> String {
    let length = buffer
        .iter()
        .position(|value| *value == 0)
        .unwrap_or(buffer.len());
    String::from_utf16_lossy(&buffer[..length])
}

fn ssid_text(ssid: &Dot11Ssid) -> String {
    let length = (ssid.length as usize).min(ssid.bytes.len());
    String::from_utf8_lossy(&ssid.bytes[..length]).into_owned()
}

fn rank(network: &WifiNetwork) -> (bool, bool, bool, u32) {
    (
        network.connected,
        network.saved,
        network.connectable,
        network.signal_quality,
    )
}

fn check(status: u32, action: &str) -> Result<(), String> {
    if status == 0 {
        Ok(())
    } else {
        Err(format!("Could not {action} (Windows error {status})"))
    }
}
