import { bandOf, DIFFICULTY_BANDS } from '@/domain'
import { cx } from '@/lib/cx'
import styles from './DifficultyMeter.module.css'

export interface DifficultyMeterProps {
  rating: number
  showRating?: boolean
}

export function DifficultyMeter({ rating, showRating = true }: DifficultyMeterProps) {
  const band = bandOf(rating)
  const level = DIFFICULTY_BANDS.findIndex((item) => item.id === band.id) + 1
  return (
    <span className={cx(styles.meter, styles[band.tone])} data-group={band.tone}>
      <span className={styles.bars} aria-hidden="true">
        {DIFFICULTY_BANDS.map((item, index) => (
          <i key={item.id} data-on={index < level} />
        ))}
      </span>
      <b className={styles.band}>{band.label}</b>
      {showRating && <span className={styles.rating}>{rating}</span>}
    </span>
  )
}
