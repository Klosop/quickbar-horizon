interface TelemetryMeterProps {
  label: string
  /** Percentage, or null when the metric is unavailable. */
  value: number | null
  detail?: string
}

export function TelemetryMeter({ label, value, detail }: TelemetryMeterProps) {
  const safe = Math.max(0, Math.min(100, value ?? 0))
  return (
    <div className="telemetry-row">
      <div className="telemetry-label">
        <strong>{label}</strong>
        <span>{value === null ? 'N/A' : detail ?? `${Math.round(value)}%`}</span>
      </div>
      <div className="telemetry-track"><span style={{ width: `${safe}%` }} /></div>
    </div>
  )
}
