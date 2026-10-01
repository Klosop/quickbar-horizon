interface SwitchProps {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: () => void
}

export function Switch({ checked, disabled = false, label, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      className="switch"
      aria-label={label}
      aria-pressed={checked}
      disabled={disabled}
      data-focusable
      onClick={onChange}
    >
      <span className="switch-knob" />
    </button>
  )
}
