use std::{
    sync::{
        Mutex, OnceLock,
        mpsc::{self, Sender},
    },
    thread,
    time::{Duration, Instant},
};

use tauri::Emitter;

use crate::{
    generated::contract::{GuideActivationMode, OverlaySettings},
    overlay,
    settings::SettingsStore,
};

const BUTTON_A: u32 = 0x0004;
const BUTTON_B: u32 = 0x0008;
const DPAD_UP: u32 = 0x0040;
const DPAD_DOWN: u32 = 0x0080;
const DPAD_LEFT: u32 = 0x0100;
const DPAD_RIGHT: u32 = 0x0200;
const LEFT_SHOULDER: u32 = 0x0400;
const RIGHT_SHOULDER: u32 = 0x0800;
const STICK_UP: u32 = 0x0001_0000;
const STICK_DOWN: u32 = 0x0002_0000;
const STICK_LEFT: u32 = 0x0004_0000;
const STICK_RIGHT: u32 = 0x0008_0000;
const REPEAT_INITIAL_DELAY: Duration = Duration::from_millis(300);
const REPEAT_INTERVAL: Duration = Duration::from_millis(90);
const DIRECTION_BINDINGS: [(u32, &str); 4] = [
    (DPAD_UP | STICK_UP, "up"),
    (DPAD_DOWN | STICK_DOWN, "down"),
    (DPAD_LEFT | STICK_LEFT, "left"),
    (DPAD_RIGHT | STICK_RIGHT, "right"),
];

/// Messages for the controller thread: GUIDE edges from GameInput, and wake-ups
/// when the overlay shows or hides (the thread sleeps while there is nothing to poll).
enum Signal {
    Guide(bool),
    Wake,
}

static SIGNALS: OnceLock<Mutex<Option<Sender<Signal>>>> = OnceLock::new();

unsafe extern "C" {
    fn qh_gameinput_start(callback: extern "C" fn(bool)) -> i32;
    fn qh_gameinput_connected() -> bool;
    fn qh_gameinput_poll() -> u32;
}

fn send(signal: Signal) {
    if let Some(sender) = SIGNALS
        .get()
        .and_then(|slot| slot.lock().ok())
        .and_then(|guard| guard.clone())
    {
        let _ = sender.send(signal);
    }
}

extern "C" fn guide_callback(pressed: bool) {
    send(Signal::Guide(pressed));
}

/// Re-checks overlay visibility on the controller thread (no-op if it never started).
pub fn wake() {
    send(Signal::Wake);
}

#[derive(Default)]
struct GuidePressDetector {
    pressed: bool,
}

impl GuidePressDetector {
    fn update(&mut self, pressed: bool) -> bool {
        let rising_edge = pressed && !self.pressed;
        self.pressed = pressed;
        rising_edge
    }
}

#[derive(Default)]
struct GuideHoldDetector {
    pressed_since: Option<Instant>,
    fired: bool,
}

impl GuideHoldDetector {
    fn set_pressed(&mut self, pressed: bool, now: Instant) {
        if pressed {
            if self.pressed_since.is_none() {
                self.pressed_since = Some(now);
                self.fired = false;
            }
        } else {
            self.pressed_since = None;
            self.fired = false;
        }
    }

    fn tick(&mut self, now: Instant, threshold: Duration) -> bool {
        let reached = self
            .pressed_since
            .is_some_and(|started| now.saturating_duration_since(started) >= threshold);
        if reached && !self.fired {
            self.fired = true;
            true
        } else {
            false
        }
    }
}

/// GUIDE activation settings, re-read on each new GUIDE press rather than every tick.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct GuideConfig {
    press_mode: bool,
    hold: Duration,
}

impl GuideConfig {
    fn from_settings(settings: &OverlaySettings) -> Self {
        Self {
            press_mode: settings.guide_activation_mode == GuideActivationMode::Press,
            hold: Duration::from_millis(u64::from(settings.guide_hold_ms)),
        }
    }

    fn load(store: &SettingsStore) -> Self {
        Self::from_settings(&store.load())
    }
}

#[derive(Clone, Copy, Default)]
struct RepeatSlot {
    held: bool,
    next_at: Option<Instant>,
}

#[derive(Default)]
struct DirectionalRepeater {
    slots: [RepeatSlot; 4],
}

impl DirectionalRepeater {
    fn tick(&mut self, buttons: u32, now: Instant) -> Vec<&'static str> {
        let mut actions = Vec::with_capacity(2);
        for (index, (mask, action)) in DIRECTION_BINDINGS.iter().enumerate() {
            let slot = &mut self.slots[index];
            let held = buttons & mask != 0;
            if !held {
                *slot = RepeatSlot::default();
                continue;
            }

            if !slot.held {
                slot.held = true;
                slot.next_at = Some(now + REPEAT_INITIAL_DELAY);
                actions.push(*action);
            } else if slot.next_at.is_some_and(|next| now >= next) {
                slot.next_at = Some(now + REPEAT_INTERVAL);
                actions.push(*action);
            }
        }
        actions
    }

    fn reset(&mut self) {
        self.slots = [RepeatSlot::default(); 4];
    }
}

pub fn start(app: tauri::AppHandle, settings: std::sync::Arc<SettingsStore>) -> bool {
    let (sender, receiver) = mpsc::channel();
    let slot = SIGNALS.get_or_init(|| Mutex::new(None));
    *slot.lock().expect("guide sender lock poisoned") = Some(sender);

    let start_result = unsafe { qh_gameinput_start(guide_callback) };
    if start_result < 0 {
        return false;
    }

    thread::Builder::new()
        .name("quickbar-gameinput".into())
        .spawn(move || {
            let mut press = GuidePressDetector::default();
            let mut hold = GuideHoldDetector::default();
            let mut repeater = DirectionalRepeater::default();
            let mut previous_buttons = 0;
            let mut guide = GuideConfig::load(&settings);

            loop {
                // Nothing to poll while the overlay is hidden and GUIDE is up:
                // sleep until GameInput reports GUIDE or the overlay is shown.
                let mut signals = Vec::new();
                if !overlay::is_visible() && !press.pressed {
                    repeater.reset();
                    previous_buttons = 0;
                    match receiver.recv() {
                        Ok(signal) => signals.push(signal),
                        Err(_) => return,
                    }
                }
                signals.extend(receiver.try_iter());

                let now = Instant::now();
                let mut press_requested = false;
                for signal in signals {
                    if let Signal::Guide(pressed) = signal {
                        if pressed && !press.pressed {
                            guide = GuideConfig::load(&settings);
                        }
                        press_requested |= press.update(pressed);
                    }
                }

                if guide.press_mode {
                    hold.set_pressed(false, now);
                    if press_requested {
                        let _ = overlay::toggle(&app);
                    }
                } else {
                    hold.set_pressed(press.pressed, now);
                    if hold.tick(now, guide.hold) {
                        let _ = overlay::toggle(&app);
                    }
                }

                let visible = overlay::is_visible();
                let buttons = if visible {
                    unsafe { qh_gameinput_poll() }
                } else {
                    0
                };
                let pressed = buttons & !previous_buttons;
                let released = previous_buttons & !buttons;
                previous_buttons = buttons;

                if visible {
                    for action in repeater.tick(buttons, now) {
                        let _ = app.emit("controller-action", action);
                    }
                    for action in edge_actions(pressed) {
                        let _ = app.emit("controller-action", action);
                    }
                    for action in release_actions(released) {
                        let _ = app.emit("controller-action", action);
                    }
                } else {
                    repeater.reset();
                }

                thread::sleep(Duration::from_millis(16));
            }
        })
        .is_ok()
}

pub fn connected() -> bool {
    unsafe { qh_gameinput_connected() }
}

fn edge_actions(buttons: u32) -> Vec<&'static str> {
    let mut actions = Vec::with_capacity(2);
    if buttons & BUTTON_A != 0 {
        actions.push("accept-down");
    }
    if buttons & BUTTON_B != 0 {
        actions.push("cancel");
    }
    if buttons & LEFT_SHOULDER != 0 {
        actions.push("previous-tab");
    }
    if buttons & RIGHT_SHOULDER != 0 {
        actions.push("next-tab");
    }
    actions
}

fn release_actions(buttons: u32) -> Vec<&'static str> {
    if buttons & BUTTON_A != 0 {
        vec!["accept-up"]
    } else {
        Vec::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guide_config_follows_settings() {
        let defaults = OverlaySettings::default();
        assert_eq!(
            GuideConfig::from_settings(&defaults),
            GuideConfig { press_mode: false, hold: Duration::from_millis(250) }
        );
        let press = OverlaySettings {
            guide_activation_mode: GuideActivationMode::Press,
            guide_hold_ms: 600,
            ..defaults
        };
        assert_eq!(
            GuideConfig::from_settings(&press),
            GuideConfig { press_mode: true, hold: Duration::from_millis(600) }
        );
    }

    #[test]
    fn press_fires_once_per_rising_edge() {
        let mut detector = GuidePressDetector::default();

        assert!(detector.update(true));
        assert!(!detector.update(true));
        assert!(!detector.update(false));
        assert!(detector.update(true));
    }

    #[test]
    fn hold_fires_once_after_threshold() {
        let start = Instant::now();
        let mut detector = GuideHoldDetector::default();
        detector.set_pressed(true, start);

        assert!(!detector.tick(
            start + Duration::from_millis(499),
            Duration::from_millis(500)
        ));
        assert!(detector.tick(
            start + Duration::from_millis(500),
            Duration::from_millis(500)
        ));
        assert!(!detector.tick(
            start + Duration::from_millis(900),
            Duration::from_millis(500)
        ));

        detector.set_pressed(false, start + Duration::from_millis(901));
        detector.set_pressed(true, start + Duration::from_millis(902));
        assert!(detector.tick(
            start + Duration::from_millis(1_402),
            Duration::from_millis(500)
        ));
    }

    #[test]
    fn button_edges_map_to_semantic_actions() {
        assert_eq!(edge_actions(DPAD_UP | BUTTON_A), vec!["accept-down"]);
        assert_eq!(release_actions(BUTTON_A), vec!["accept-up"]);
        assert_eq!(
            edge_actions(BUTTON_B | RIGHT_SHOULDER),
            vec!["cancel", "next-tab"]
        );
    }

    #[test]
    fn directions_repeat_after_delay_and_reset_on_release() {
        let start = Instant::now();
        let mut repeater = DirectionalRepeater::default();

        assert_eq!(repeater.tick(DPAD_UP, start), vec!["up"]);
        assert!(
            repeater
                .tick(DPAD_UP, start + Duration::from_millis(299))
                .is_empty()
        );
        assert_eq!(
            repeater.tick(DPAD_UP, start + Duration::from_millis(300)),
            vec!["up"]
        );
        assert_eq!(
            repeater.tick(DPAD_UP, start + Duration::from_millis(390)),
            vec!["up"]
        );
        assert!(
            repeater
                .tick(0, start + Duration::from_millis(400))
                .is_empty()
        );
        assert_eq!(
            repeater.tick(STICK_UP, start + Duration::from_millis(401)),
            vec!["up"]
        );
    }
}
