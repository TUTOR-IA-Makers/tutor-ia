import { bandOf, DIFFICULTY_BANDS } from '@/domain'
import { cx } from '@/lib/cx'
import styles from './DifficultyMeter.module.css'

type Group = 'easy' | 'medium' | 'hard'

/** Three colors for five bands: the bar count tells neighbours apart. */
const GROUP: Record<(typeof DIFFICULTY_BANDS)[number]['id'], Group> = {
  'muito-facil': 'easy',
  facil: 'easy',
  medio: 'medium',
  dificil: 'hard',
  'muito-dificil': 'hard',
}

export interface DifficultyMeterProps {
  rating: number
  showRating?: boolean
}

export function DifficultyMeter({ rating, showRating = true }: DifficultyMeterProps) {
  const band = bandOf(rating)
  const level = DIFFICULTY_BANDS.findIndex((item) => item.id === band.id) + 1
  return (
    <span className={cx(styles.meter, styles[GROUP[band.id]])} data-group={GROUP[band.id]}>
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
