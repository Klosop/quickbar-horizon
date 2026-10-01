import { cx } from '../cx'

interface SegmentedSettingProps<T extends string> {
  title: string
  description?: string
  options: ReadonlyArray<{ value: T; label: string }>
  value: T
  /** Stack the segments under the title, full width (long option lists). */
  stacked?: boolean
  segmentedClassName?: string
  onChange: (value: T) => void
}

export function SegmentedSetting<T extends string>({
  title,
  description,
  options,
  value,
  stacked = false,
  segmentedClassName,
  onChange,
}: SegmentedSettingProps<T>) {
  return (
    <div className="sd-list-item setting-block">
      <div className={cx('setting-heading', stacked && 'category-tabs-setting')}>
        {description ? (
          <span>
            <span className="sd-list-title">{title}</span>
            <span className="sd-list-subtitle">{description}</span>
          </span>
        ) : (
          <span className="sd-list-title">{title}</span>
        )}
        <div className={cx('segmented', segmentedClassName)}>
          {options.map((option) => (
            <button
              type="button"
              key={option.value}
              className={value === option.value ? 'active' : undefined}
              data-focusable
              onClick={() => onChange(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
