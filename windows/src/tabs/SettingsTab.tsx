import { SegmentedSetting } from '../components/SegmentedSetting'
import { SettingToggle } from '../components/SettingToggle'
import { SliderRow } from '../components/SliderRow'
import { cx } from '../cx'
import { ACCENT_COLOR_PRESETS, SETTING_COPY, SETTING_OPTIONS, SETTING_RANGES } from '../generated/contract'
import { Activity, Gamepad2, Monitor, Power, RotateCcw } from '../generated/icons'
import type { OverlaySettingsApi } from '../hooks/useOverlaySettings'
import { exitApplication } from '../native'

export function SettingsTab({ settings }: { settings: OverlaySettingsApi }) {
  const { value, update } = settings
  const guidePress = value.guideActivationMode === 'press'

  return (
    <section className="qam-section">
      <SettingToggle
        title={SETTING_COPY.backgroundDim.label}
        subtitle={SETTING_COPY.backgroundDim.description}
        checked={value.backgroundDim}
        onChange={() => update('backgroundDim', !value.backgroundDim)}
      />
      <SliderRow
        icon={<Monitor size={20} />}
        label={SETTING_COPY.dimAmount.label}
        value={value.dimAmount}
        {...SETTING_RANGES.dimAmount}
        disabled={!value.backgroundDim}
        onChange={(next) => update('dimAmount', next)}
      />
      <SliderRow
        icon={<Activity size={20} />}
        label={SETTING_COPY.menuOpacity.label}
        {...SETTING_RANGES.menuOpacity}
        value={value.menuOpacity}
        onChange={(next) => update('menuOpacity', next)}
      />
      <SettingToggle
        title={SETTING_COPY.autoDismiss.label}
        subtitle={SETTING_COPY.autoDismiss.description}
        checked={value.autoDismiss}
        onChange={() => update('autoDismiss', !value.autoDismiss)}
      />
      <SettingToggle
        title={SETTING_COPY.startAtLogin.label}
        subtitle={SETTING_COPY.startAtLogin.description}
        checked={value.startAtLogin}
        onChange={() => update('startAtLogin', !value.startAtLogin)}
      />
      <SettingToggle
        title={SETTING_COPY.gameBarGuideDisabled.label}
        subtitle={value.gameBarGuideDisabled ? 'Xbox Game Bar GUIDE binding disabled' : 'Xbox Game Bar may also open'}
        checked={value.gameBarGuideDisabled}
        onChange={settings.toggleGameBarGuide}
      />

      <SegmentedSetting
        title={SETTING_COPY.menuPosition.label}
        options={SETTING_OPTIONS.menuPosition}
        value={value.menuPosition}
        onChange={(next) => update('menuPosition', next)}
      />
      <SegmentedSetting
        title={SETTING_COPY.categoryTabsPosition.label}
        options={SETTING_OPTIONS.categoryTabsPosition}
        value={value.categoryTabsPosition}
        stacked
        onChange={(next) => update('categoryTabsPosition', next)}
      />
      <SegmentedSetting
        title={SETTING_COPY.systemTabPosition.label}
        options={SETTING_OPTIONS.systemTabPosition}
        value={value.systemTabPosition}
        stacked
        segmentedClassName="system-tab-position-setting"
        onChange={settings.updateSystemTabPosition}
      />
      <SegmentedSetting
        title={SETTING_COPY.guideActivationMode.label}
        description={SETTING_COPY.guideActivationMode.description}
        options={SETTING_OPTIONS.guideActivationMode}
        value={value.guideActivationMode}
        onChange={(next) => update('guideActivationMode', next)}
      />

      <div className={cx('sd-list-item setting-block guide-hold-setting', guidePress && 'disabled')}>
        <div className="setting-heading">
          <span>
            <span className="sd-list-title">{SETTING_COPY.guideHoldMs.label}</span>
            <span className="sd-list-subtitle">
              {guidePress ? 'Available when GUIDE Activation is set to Hold' : 'Hold to toggle Quickbar'}
            </span>
          </span>
          <strong>{value.guideHoldMs} ms</strong>
        </div>
        <SliderRow
          icon={<Gamepad2 size={20} />}
          label="Guide hold duration"
          {...SETTING_RANGES.guideHoldMs}
          value={value.guideHoldMs}
          disabled={guidePress}
          onChange={(next) => update('guideHoldMs', next)}
        />
      </div>

      <div className="sd-list-item setting-block">
        <span className="sd-list-title">{SETTING_COPY.accentColor.label}</span>
        <div className="color-swatches">
          {ACCENT_COLOR_PRESETS.map((color) => (
            <button
              type="button"
              key={color}
              className={value.accentColor === color ? 'selected' : undefined}
              style={{ backgroundColor: color }}
              aria-label={`Use ${color} accent`}
              data-focusable
              onClick={() => update('accentColor', color)}
            />
          ))}
        </div>
      </div>

      <div className="settings-actions">
        <button type="button" className="secondary-action" data-focusable onClick={() => void settings.reset()}>
          <RotateCcw size={18} /> Reset Defaults
        </button>
        <button type="button" className="danger-action" data-focusable onClick={() => void exitApplication()}>
          <Power size={18} /> Exit Quickbar
        </button>
      </div>
    </section>
  )
}
