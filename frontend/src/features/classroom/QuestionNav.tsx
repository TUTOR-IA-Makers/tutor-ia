import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'
import { Icon } from '@/components/ui'
import { activityProgress, formatGrade, gradeTone, type ActivitySummary, type Unit } from '@/domain'
import { cx } from '@/lib/cx'
import styles from './Classroom.module.css'

const TONE = {
  success: styles.navSuccess,
  warning: styles.navWarning,
  danger: styles.navDanger,
}

function stateOf(question: ActivitySummary): string {
  const progress = activityProgress(question)
  if (progress === 'nova') return 'não respondida'
  if (progress === 'aguardando') return 'aguardando nota'
  return `nota ${formatGrade(question.bestGrade)}`
}

/**
 * The list's questions as numbered boxes, the way Moodle shows a quiz: where
 * you are, what you answered and how it went, one click from any other.
 */
export function QuestionNav({
  unit,
  questions,
  currentId,
  student,
}: {
  unit: Unit
  questions: readonly ActivitySummary[]
  currentId: string
  student: boolean
}) {
  return (
    <nav className={styles.navCard} aria-label="Questões da lista">
      <p className={styles.navTitle}>{unit.title}</p>
      <ol className={styles.navGrid}>
        {questions.map((question, index) => {
          const progress = activityProgress(question)
          const current = question.id === currentId
          return (
            <li key={question.id}>
              <Link
                to={`/atividades/${question.id}`}
                aria-current={current ? 'page' : undefined}
                aria-label={`Questão ${String(index + 1)}: ${question.title}${student ? `, ${stateOf(question)}` : ''}`}
                title={question.title}
                className={cx(
                  styles.navBox,
                  current && styles.navCurrent,
                  student && progress === 'aguardando' && styles.navPending,
                  student &&
                    progress === 'avaliada' &&
                    question.bestGrade !== null &&
                    TONE[gradeTone(question.bestGrade)],
                )}
              >
                {index + 1}
              </Link>
            </li>
          )
        })}
      </ol>
      {student && (
        <ul className={styles.navLegend} aria-hidden="true">
          <li>
            <span className={cx(styles.navSwatch, styles.navSuccess)} /> 7 ou mais
          </li>
          <li>
            <span className={cx(styles.navSwatch, styles.navDanger)} /> abaixo de 5
          </li>
          <li>
            <span className={styles.navSwatch} /> não respondida
          </li>
        </ul>
      )}
      <Link to={`/listas/${unit.id}`} className={styles.navBack}>
        <Icon icon={ArrowLeft} /> Voltar à lista
      </Link>
    </nav>
  )
}
