import { Link } from 'react-router'
import { Checkbox } from '@/components/ui'
import { contentLabel, type QuestionSummary } from '@/domain'
import { cx } from '@/lib/cx'
import { formatDate } from '@/lib/formatDate'
import { DifficultyMeter } from './DifficultyMeter'
import { questionPath } from './paths'
import { QuestionStatusIcon } from './QuestionStatusIcon'
import styles from './QuestionCard.module.css'

export interface QuestionCardProps {
  question: QuestionSummary
  selecting?: boolean
  selectable?: boolean
  selected?: boolean
  onSelectedChange?: (selected: boolean) => void
}

export function QuestionCard({
  question,
  selecting = false,
  selectable = false,
  selected = false,
  onSelectedChange,
}: QuestionCardProps) {
  const checkable = selecting && selectable
  const dimmed = selecting && !selectable
  const titleId = `${question.id}-title`

  return (
    // The click on the card only repeats what the checkbox already offers to the keyboard.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <article
      className={cx(
        styles.card,
        selected && styles.selected,
        checkable && styles.checkable,
        dimmed && styles.dimmed,
        !selecting && styles.linked,
      )}
      aria-labelledby={titleId}
      onClick={checkable ? () => onSelectedChange?.(!selected) : undefined}
    >
      <div className={styles.top}>
        <span className={styles.meta}>
          <span className={styles.content}>{contentLabel(question.contentId)}</span>
          <time className={styles.date} dateTime={question.createdAt}>
            {formatDate(question.createdAt)}
          </time>
        </span>
        <span className={styles.marks}>
          {checkable && (
            <Checkbox
              label={`Selecionar ${question.title}`}
              hideLabel
              checked={selected}
              onClick={(event) => {
                event.stopPropagation()
              }}
              onChange={(event) => onSelectedChange?.(event.target.checked)}
            />
          )}
          <QuestionStatusIcon status={question.status} />
        </span>
      </div>
      <h3 id={titleId} className={styles.title}>
        {selecting ? (
          question.title
        ) : (
          <Link to={questionPath(question.id)} className={styles.link}>
            {question.title}
          </Link>
        )}
      </h3>
      <div className={styles.base}>
        <DifficultyMeter rating={question.difficulty.min} />
        <span className={styles.code} title={question.code}>
          {question.code}
        </span>
      </div>
    </article>
  )
}
