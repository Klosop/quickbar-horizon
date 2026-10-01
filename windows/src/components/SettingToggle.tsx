import { Switch } from './Switch'

interface SettingToggleProps {
  title: string
  subtitle: string
  checked: boolean
  disabled?: boolean
  onChange: () => void
}

/** List row with a title, subtitle and trailing switch. */
export function SettingToggle({ title, subtitle, checked, disabled = false, onChange }: SettingToggleProps) {
  return (
    <div className="sd-list-item">
      <span className="sd-list-left">
        <span>
          <span className="sd-list-title">{title}</span>
          <span className="sd-list-subtitle">{subtitle}</span>
        </span>
      </span>
      <Switch checked={checked} disabled={disabled} label={title} onChange={onChange} />
    </div>
  )
}
