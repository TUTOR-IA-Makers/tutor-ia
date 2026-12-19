import { useRef, useState, type CSSProperties } from 'react'
import styles from './EditableNumber.module.css'

export interface EditableNumberProps {
  value: number
  onCommit: (value: number) => void
  /** Rounds and clamps what was typed; the field shows the result. */
  normalize: (value: number) => number
  label: string
  maxLength: number
  'aria-describedby'?: string | undefined
}

/** Only digits get in; Esc or an empty field keeps the old value. */
export function EditableNumber({
  value,
  onCommit,
  normalize,
  label,
  maxLength,
  'aria-describedby': describedBy,
}: EditableNumberProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const cancelled = useRef(false)

  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      className={styles.number}
      style={{ '--digits': maxLength } as CSSProperties}
      maxLength={maxLength}
      value={draft ?? String(value)}
      aria-label={label}
      aria-describedby={describedBy}
      onFocus={(event) => {
        setDraft(String(value))
        event.currentTarget.select()
      }}
      onChange={(event) => {
        setDraft(event.target.value.replace(/\D/g, '').slice(0, maxLength))
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          // Enter confirms the number; it must not submit the whole form.
          event.preventDefault()
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          cancelled.current = true
          event.currentTarget.blur()
        } else if (
          event.key.length === 1 &&
          !/\d/.test(event.key) &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey
        ) {
          event.preventDefault()
        }
      }}
      onBlur={() => {
        const typed = draft
        setDraft(null)
        if (cancelled.current) {
          cancelled.current = false
          return
        }
        if (typed === null || typed === '') return
        onCommit(normalize(Number(typed)))
      }}
    />
  )
}
