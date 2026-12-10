import { Fragment, type ReactNode } from 'react'
import { bandOf, contentById, formatRating, type QuestionDraft } from '@/domain'
import { cx } from '@/lib/cx'
import { BAND_TONE } from './bandTone'
import styles from './GenerateSummary.module.css'

export interface GenerateSummaryProps {
  draft: Pick<QuestionDraft, 'contentId' | 'difficulty' | 'testCaseCount' | 'structures'>
  labelOf: (id: string) => string
}

export function GenerateSummary({ draft, labelOf }: GenerateSummaryProps) {
  const content = contentById(draft.contentId)
  const band = bandOf(draft.difficulty.max)
  const required = draft.structures.required.map(labelOf)
  const forbidden = draft.structures.forbidden.map(labelOf)
  const parts: ReactNode[] = [
    content && <b key="content">{content.shortLabel}</b>,
    <b key="band" className={cx(styles[BAND_TONE[band.id]])}>
      {band.label} {formatRating(draft.difficulty)}
    </b>,
    `${String(draft.testCaseCount)} ${draft.testCaseCount === 1 ? 'caso' : 'casos'}`,
    required.length > 0 && `usa ${required.join(', ')}`,
    forbidden.length > 0 && `sem ${forbidden.join(', ')}`,
  ].filter(Boolean)
  return (
    <p className={styles.summary} aria-live="polite">
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && (
            <span className={styles.separator} aria-hidden="true">
              /
            </span>
          )}
          {part}
        </Fragment>
      ))}
    </p>
  )
}
