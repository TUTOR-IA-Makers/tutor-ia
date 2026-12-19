import { formatGrade, gradeTone } from '@/domain'
import { cx } from '@/lib/cx'
import styles from './Classroom.module.css'

/** A grade in the colour of how it went; a dash when there is none yet. */
export function GradePill({ grade, size = 'md' }: { grade: number | null; size?: 'md' | 'lg' }) {
  return (
    <span
      className={cx(
        styles.gradePill,
        size === 'lg' && styles.gradePillLg,
        grade === null ? styles.neutral : styles[gradeTone(grade)],
      )}
    >
      <span aria-hidden="true">{formatGrade(grade)}</span>
      <span className="visually-hidden">
        {grade === null ? 'Sem nota' : `Nota ${formatGrade(grade)} de 10`}
      </span>
    </span>
  )
}
