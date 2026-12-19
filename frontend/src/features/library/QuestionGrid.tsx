import { can, type QuestionSummary } from '@/domain'
import { QuestionCard } from '@/features/questions'
import styles from './QuestionGrid.module.css'

export interface QuestionGridProps {
  questions: readonly QuestionSummary[]
  selecting: boolean
  isSelected: (id: string) => boolean
  onToggle: (id: string, selected: boolean) => void
}

export function QuestionGrid({ questions, selecting, isSelected, onToggle }: QuestionGridProps) {
  return (
    <ul className={styles.grid} aria-label="Questões">
      {questions.map((question) => (
        <li key={question.id} className={styles.item}>
          <QuestionCard
            question={question}
            selecting={selecting}
            // Anything that finished generating: to delete it, and if approved, to export it.
            selectable={can(question.status, 'delete')}
            selected={isSelected(question.id)}
            onSelectedChange={(selected) => {
              onToggle(question.id, selected)
            }}
          />
        </li>
      ))}
    </ul>
  )
}
