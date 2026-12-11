import { Gauge } from 'lucide-react'
import { useId } from 'react'
import { Slider } from '@/components/ui'
import {
  bandOf,
  DIFFICULTY_BANDS,
  RATING_MAX,
  RATING_MIN,
  RATING_STEP,
  snapRating,
  type DifficultyRange,
} from '@/domain'
import { cx } from '@/lib/cx'
import { EditableNumber } from './EditableNumber'
import { FormSection } from './FormSection'
import styles from './DifficultyField.module.css'

export interface DifficultyFieldProps {
  value: DifficultyRange
  onChange: (value: DifficultyRange) => void
  error?: string | undefined
}

const valueText = (rating: number) => `${String(rating)}, ${bandOf(rating).label}`

// One rating, sent to the API as both ends of the range: a wide range made the
// model guess which end to aim for.
export function DifficultyField({ value, onChange, error }: DifficultyFieldProps) {
  const current = bandOf(value.max)
  const id = useId()
  const errorId = error ? `${id}-error` : undefined
  const setRating = (rating: number) => {
    onChange({ min: rating, max: rating })
  }
  return (
    <FormSection title="Dificuldade" icon={Gauge}>
      <div className={styles.field}>
        <p className={styles.readout} aria-live="polite">
          <EditableNumber
            value={value.max}
            normalize={snapRating}
            maxLength={String(RATING_MAX).length}
            label={`Valor da dificuldade, de ${String(RATING_MIN)} a ${String(RATING_MAX)}`}
            aria-describedby={errorId}
            onCommit={setRating}
          />
          <span className={cx(styles.name, styles[current.tone])}>{current.label}</span>
        </p>
        <Slider
          min={RATING_MIN}
          max={RATING_MAX}
          step={RATING_STEP}
          value={value.max}
          onChange={setRating}
          label="Dificuldade"
          valueText={valueText}
          aria-describedby={errorId}
        />
        <ol className={styles.bands} aria-hidden="true">
          {DIFFICULTY_BANDS.map((band, index) => {
            const start = DIFFICULTY_BANDS[index - 1]?.max ?? RATING_MIN
            return (
              <li
                key={band.id}
                className={cx(styles.band, styles[band.tone])}
                data-current={band.id === current.id}
                style={{ flexGrow: band.max - start }}
              >
                {band.label}
              </li>
            )
          })}
        </ol>
        {error && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </FormSection>
  )
}
