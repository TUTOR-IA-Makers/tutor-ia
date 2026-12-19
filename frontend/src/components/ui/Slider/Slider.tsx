import type { CSSProperties } from 'react'
import styles from './Slider.module.css'

export interface SliderProps {
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
  label: string
  valueText?: (value: number) => string
  'aria-describedby'?: string | undefined
}

export function Slider({
  min,
  max,
  step,
  value,
  onChange,
  label,
  valueText = String,
  'aria-describedby': describedBy,
}: SliderProps) {
  const fill = {
    '--slider-fill': `${String(((value - min) / (max - min)) * 100)}%`,
  } as CSSProperties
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
        value={value}
        aria-label={label}
        aria-valuetext={valueText(value)}
        aria-describedby={describedBy}
        onChange={(event) => {
          onChange(Number(event.target.value))
        }}
      />
    </div>
  )
}
