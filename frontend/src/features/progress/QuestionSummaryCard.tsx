import { DescriptionList, Panel } from '@/components/ui'
import { contentLabel, type QuestionSummary } from '@/domain'
import { ContentIcon, DifficultyMeter } from '@/features/questions'
import { cx } from '@/lib/cx'
import styles from './QuestionSummaryCard.module.css'

export interface QuestionSummaryCardProps {
  question: QuestionSummary
}

export function QuestionSummaryCard({ question }: QuestionSummaryCardProps) {
  return (
    <Panel title={question.title}>
      <DescriptionList
        items={[
          {
            term: 'Conteúdo',
            value: (
              <span className={styles.content}>
                <ContentIcon contentId={question.contentId} className={cx(styles.icon)} />
                {contentLabel(question.contentId)}
              </span>
            ),
          },
          { term: 'Dificuldade', value: <DifficultyMeter rating={question.difficulty.min} /> },
          { term: 'Casos de teste', value: question.testCaseCount },
        ]}
      />
    </Panel>
  )
}
