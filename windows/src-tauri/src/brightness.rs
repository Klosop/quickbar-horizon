use std::{
    sync::{
        Arc,
        atomic::{AtomicU8, Ordering},
        mpsc::{self, Receiver, RecvTimeoutError, Sender},
    },
    thread,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use wmi::WMIConnection;

const UNKNOWN_BRIGHTNESS: u8 = u8::MAX;
const REFRESH_INTERVAL: Duration = Duration::from_secs(2);
const COMMAND_TIMEOUT: Duration = Duration::from_secs(2);

pub struct BrightnessService {
    commands: Sender<BrightnessCommand>,
    current: Arc<AtomicU8>,
}

enum BrightnessCommand {
    Set {
        value: u8,
        reply: Sender<Result<(), String>>,
    },
}

struct BrightnessWorker {
    connection: WMIConnection,
    method_path: String,
}

#[derive(Deserialize)]
#[allow(non_snake_case)]
struct WmiMonitorBrightness {
    CurrentBrightness: u8,
}

#[derive(Deserialize)]
#[allow(non_snake_case)]
struct WmiMonitorBrightnessMethods {
    __Path: String,
}

#[derive(Serialize)]
#[allow(non_snake_case)]
struct SetBrightnessInput {
    Timeout: u32,
    Brightness: u8,
}

impl BrightnessService {
    pub fn new() -> Self {
        let (commands, receiver) = mpsc::channel();
        let current = Arc::new(AtomicU8::new(UNKNOWN_BRIGHTNESS));
        let worker_current = Arc::clone(&current);

        let _ = thread::Builder::new()
            .name("brightness-wmi".into())
            .spawn(move || brightness_worker(receiver, worker_current));

        Self { commands, current }
    }

    pub fn current(&self) -> Option<f32> {
        let value = self.current.load(Ordering::Relaxed);
        (value != UNKNOWN_BRIGHTNESS).then_some(value as f32)
    }

    pub fn set(&self, value: f32) -> Result<(), String> {
        let value = value.clamp(0.0, 100.0).round() as u8;
        let (reply, response) = mpsc::channel();
        self.commands
            .send(BrightnessCommand::Set { value, reply })
            .map_err(|_| "brightness service is unavailable".to_owned())?;
        response
            .recv_timeout(COMMAND_TIMEOUT)
            .map_err(|_| "brightness control timed out".to_owned())?
    }
}

fn brightness_worker(receiver: Receiver<BrightnessCommand>, current: Arc<AtomicU8>) {
    let mut worker = connect_worker(&current).ok();

    loop {
        match receiver.recv_timeout(REFRESH_INTERVAL) {
            Ok(BrightnessCommand::Set { value, reply }) => {
                if worker.is_none() {
                    worker = connect_worker(&current).ok();
                }

                let result = worker
                    .as_ref()
                    .ok_or_else(|| "brightness control is unavailable for this display".to_owned())
                    .and_then(|worker| worker.set(value));

                if result.is_ok() {
                    current.store(value, Ordering::Relaxed);
                } else {
                    worker = None;
                    current.store(UNKNOWN_BRIGHTNESS, Ordering::Relaxed);
                }
                let _ = reply.send(result);
            }
            Err(RecvTimeoutError::Timeout) => {
                if worker.is_none() {
                    worker = connect_worker(&current).ok();
                } else if let Some(active_worker) = worker.as_ref()
                    && active_worker.refresh(&current).is_err()
                {
                    worker = None;
                    current.store(UNKNOWN_BRIGHTNESS, Ordering::Relaxed);
                }
            }
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
}

fn connect_worker(current: &AtomicU8) -> Result<BrightnessWorker, String> {
    let connection =
        WMIConnection::with_namespace_path("ROOT\\WMI").map_err(|error| error.to_string())?;
    let methods = connection
        .query::<WmiMonitorBrightnessMethods>()
        .map_err(|error| error.to_string())?;
    let method_path = methods
        .into_iter()
        .next()
        .map(|method| method.__Path)
        .ok_or_else(|| "brightness control is unavailable for this display".to_owned())?;

    let worker = BrightnessWorker {
        connection,
        method_path,
    };
    worker.refresh(current)?;
    Ok(worker)
}

impl BrightnessWorker {
    fn refresh(&self, current: &AtomicU8) -> Result<(), String> {
        let value = self
            .connection
            .query::<WmiMonitorBrightness>()
            .map_err(|error| error.to_string())?
            .into_iter()
            .next()
            .map(|monitor| monitor.CurrentBrightness)
            .ok_or_else(|| "brightness control is unavailable for this display".to_owned())?;
        current.store(value, Ordering::Relaxed);
        Ok(())
    }

    fn set(&self, value: u8) -> Result<(), String> {
        let output = self
            .connection
            .exec_instance_method::<WmiMonitorBrightnessMethods, serde_json::Value>(
                &self.method_path,
                "WmiSetBrightness",
                SetBrightnessInput {
                    Timeout: 0,
                    Brightness: value,
                },
            )
            .map_err(|error| error.to_string())?;

        validate_set_result(&output)
    }
}

fn validate_set_result(output: &serde_json::Value) -> Result<(), String> {
    match output
        .get("ReturnValue")
        .and_then(serde_json::Value::as_u64)
    {
        Some(0) | None => Ok(()),
        Some(status) => Err(format!("Windows rejected the brightness change ({status})")),
    }
}

#[cfg(test)]
mod tests {
    use super::validate_set_result;
    use serde_json::json;

    #[test]
    fn empty_wmi_set_result_is_successful() {
        assert_eq!(validate_set_result(&serde_json::Value::Null), Ok(()));
    }

    #[test]
    fn explicit_wmi_set_status_is_checked() {
        assert_eq!(validate_set_result(&json!({ "ReturnValue": 0 })), Ok(()));
        assert!(validate_set_result(&json!({ "ReturnValue": 1 })).is_err());
    }
}
