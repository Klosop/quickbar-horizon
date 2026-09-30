use std::{
    sync::{Arc, Condvar, Mutex},
    thread,
    time::Duration,
};

use windows::{
    Win32::{
        Foundation::PROPERTYKEY,
        Media::Audio::{
            DEVICE_STATE, EDataFlow, ERole, IMMDeviceEnumerator, IMMNotificationClient,
            IMMNotificationClient_Impl, MMDeviceEnumerator,
        },
        System::Com::{CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx},
    },
    core::{PCWSTR, implement},
};

#[derive(Clone)]
pub struct AudioChangeSignal {
    state: Arc<AudioChangeState>,
}

struct AudioChangeState {
    generation: Mutex<u64>,
    changed: Condvar,
}

#[implement(IMMNotificationClient)]
struct EndpointNotificationClient {
    signal: AudioChangeSignal,
}

impl AudioChangeSignal {
    pub fn new() -> Self {
        let signal = Self {
            state: Arc::new(AudioChangeState {
                generation: Mutex::new(0),
                changed: Condvar::new(),
            }),
        };
        let watcher_signal = signal.clone();
        let _ = thread::Builder::new()
            .name("audio-endpoint-events".into())
            .spawn(move || {
                let _ = watch_audio_endpoints(watcher_signal);
            });
        signal
    }

    pub fn generation(&self) -> u64 {
        *self
            .state
            .generation
            .lock()
            .expect("audio generation lock poisoned")
    }

    pub fn wait_for_change(&self, observed: u64, timeout: Duration) -> u64 {
        let generation = self
            .state
            .generation
            .lock()
            .expect("audio generation lock poisoned");
        let (generation, _) = self
            .state
            .changed
            .wait_timeout_while(generation, timeout, |current| *current == observed)
            .expect("audio generation lock poisoned while waiting");
        *generation
    }

    fn mark_changed(&self) {
        let mut generation = self
            .state
            .generation
            .lock()
            .expect("audio generation lock poisoned");
        *generation = generation.wrapping_add(1);
        self.state.changed.notify_all();
    }
}

#[allow(non_snake_case)]
impl IMMNotificationClient_Impl for EndpointNotificationClient_Impl {
    fn OnDeviceStateChanged(
        &self,
        _device_id: &PCWSTR,
        _new_state: DEVICE_STATE,
    ) -> windows::core::Result<()> {
        self.signal.mark_changed();
        Ok(())
    }

    fn OnDeviceAdded(&self, _device_id: &PCWSTR) -> windows::core::Result<()> {
        self.signal.mark_changed();
        Ok(())
    }

    fn OnDeviceRemoved(&self, _device_id: &PCWSTR) -> windows::core::Result<()> {
        self.signal.mark_changed();
        Ok(())
    }

    fn OnDefaultDeviceChanged(
        &self,
        _flow: EDataFlow,
        _role: ERole,
        _default_device_id: &PCWSTR,
    ) -> windows::core::Result<()> {
        self.signal.mark_changed();
        Ok(())
    }

    fn OnPropertyValueChanged(
        &self,
        _device_id: &PCWSTR,
        _key: &PROPERTYKEY,
    ) -> windows::core::Result<()> {
        self.signal.mark_changed();
        Ok(())
    }
}

fn watch_audio_endpoints(signal: AudioChangeSignal) -> Result<(), String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|error| error.to_string())?;
        let client: IMMNotificationClient = EndpointNotificationClient {
            signal: signal.clone(),
        }
        .into();
        enumerator
            .RegisterEndpointNotificationCallback(&client)
            .map_err(|error| error.to_string())?;
        signal.mark_changed();

        loop {
            thread::park();
        }
    }
}
