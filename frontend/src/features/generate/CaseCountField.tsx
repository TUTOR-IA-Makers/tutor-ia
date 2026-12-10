import { FlaskConical } from 'lucide-react'
import { useId } from 'react'
import { RangeSlider } from '@/components/ui'
import { cx } from '@/lib/cx'
import { EditableNumber } from './EditableNumber'
import { FormSection } from './FormSection'
import { TEST_CASES_MAX, TEST_CASES_MIN } from './schema'
import styles from './CaseCountField.module.css'

export interface CaseCountFieldProps {
  value: number
  onChange: (value: number) => void
  error?: string | undefined
}

const CASE_SHORTCUTS = [5, 10, 15, 20] as const

const clamp = (value: number) => Math.min(TEST_CASES_MAX, Math.max(TEST_CASES_MIN, value))

export function CaseCountField({ value, onChange, error }: CaseCountFieldProps) {
  const id = useId()
  const errorId = error ? `${id}-error` : undefined
  return (
    <FormSection title="Casos de teste" icon={FlaskConical}>
      <div className={styles.field}>
        <div className={styles.readout}>
          <EditableNumber
            value={value}
            normalize={clamp}
            maxLength={String(TEST_CASES_MAX).length}
            label={`Quantidade de casos de teste, de ${String(TEST_CASES_MIN)} a ${String(TEST_CASES_MAX)}`}
            aria-describedby={errorId}
            onCommit={onChange}
          />
          <span className={styles.name}>casos</span>
          <div className={styles.shortcuts} role="group" aria-label="Quantidades comuns">
            {CASE_SHORTCUTS.map((shortcut) => (
              <button
                key={shortcut}
                type="button"
                className={cx(styles.shortcut, value === shortcut && styles.current)}
                aria-pressed={value === shortcut}
                onClick={() => {
                  onChange(shortcut)
                }}
              >
                {shortcut}
              </button>
            ))}
          </div>
        </div>
        <RangeSlider
          min={TEST_CASES_MIN}
          max={TEST_CASES_MAX}
          step={1}
          value={{ min: value, max: value }}
          onChange={({ max }) => {
            onChange(max)
          }}
          minLabel="Casos de teste"
          {...(errorId ? { 'aria-describedby': errorId } : {})}
        />
        <p className={styles.scale} aria-hidden="true">
          <span>{TEST_CASES_MIN}</span>
          <span>{TEST_CASES_MAX}</span>
        </p>
        {error && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </FormSection>
  )
}
