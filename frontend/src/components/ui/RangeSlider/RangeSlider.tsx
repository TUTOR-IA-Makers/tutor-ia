import type { CSSProperties } from 'react'
import styles from './RangeSlider.module.css'
import { cx } from '@/lib/cx'

export interface RangeValue {
  min: number
  max: number
}

export interface RangeSliderProps {
  min: number
  max: number
  step: number
  value: RangeValue
  onChange: (value: RangeValue) => void
  minLabel: string
  /** Omit it for a single thumb: the value is one number, sent as min and max. */
  maxLabel?: string
  valueText?: (value: number) => string
  'aria-describedby'?: string | undefined
}

function percent(value: number, min: number, max: number): string {
  return `${String(((value - min) / (max - min)) * 100)}%`
}

export function RangeSlider({
  min,
  max,
  step,
  value,
  onChange,
  minLabel,
  maxLabel,
  valueText = String,
  'aria-describedby': describedBy,
}: RangeSliderProps) {
  const single = maxLabel === undefined
  const fill = {
    '--range-from': single ? '0%' : percent(value.min, min, max),
    '--range-to': percent(value.max, min, max),
  } as CSSProperties

  if (single) {
    return (
      <div className={styles.slider} style={fill}>
        <div className={styles.track} aria-hidden="true">
          <div className={styles.fill} />
        </div>
        <input
          type="range"
          className={cx(styles.input, styles.single)}
          min={min}
          max={max}
          step={step}
          value={value.max}
          aria-label={minLabel}
          aria-valuetext={valueText(value.max)}
          aria-describedby={describedBy}
          onChange={(event) => {
            const rating = Number(event.target.value)
            onChange({ min: rating, max: rating })
          }}
        />
      </div>
    )
  }

  return (
    <div className={styles.slider} style={fill}>
      <div className={styles.track} aria-hidden="true">
        <div className={styles.fill} />
      </div>
      <input
        type="range"
        className={styles.input}
        min={min}
        max={max}
        step={step}
        value={value.min}
        aria-label={minLabel}
        aria-valuetext={valueText(value.min)}
        aria-describedby={describedBy}
        onChange={(event) => {
          onChange({ min: Math.min(Number(event.target.value), value.max), max: value.max })
        }}
      />
      <input
        type="range"
        className={styles.input}
        min={min}
        max={max}
        step={step}
        value={value.max}
        aria-label={maxLabel}
        aria-valuetext={valueText(value.max)}
        aria-describedby={describedBy}
        onChange={(event) => {
          onChange({ min: value.min, max: Math.max(Number(event.target.value), value.min) })
        }}
      />
    </div>
  )
}
