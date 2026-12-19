import { CircleCheck, Circle } from 'lucide-react'
import { useId } from 'react'
import { Icon, ProgressBar } from '@/components/ui'
import { classroomProgress, milestones, type ClassroomDetail } from '@/domain'
import { cx } from '@/lib/cx'
import styles from './Journey.module.css'

/** "Seu percurso": the class's answered count and a short trail of milestones. */
export function JourneyCard({ classroom }: { classroom: ClassroomDetail }) {
  const titleId = useId()
  const { answered, total } = classroomProgress(classroom)
  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.cardTitle}>
        Seu percurso
      </h2>
      <div className={styles.meter}>
        <div className={styles.meterRow}>
          <span>Questões respondidas</span>
          <strong>
            {answered} de {total}
          </strong>
        </div>
        <ProgressBar
          value={answered}
          max={total}
          label="Questões respondidas na turma"
          valueText={`${String(answered)} de ${String(total)}`}
        />
      </div>
      <ol className={styles.trail}>
        {milestones(classroom).map((step) => (
          <li key={step.id} className={styles.step}>
            <Icon
              icon={step.done ? CircleCheck : Circle}
              size="md"
              className={cx(styles.stepMark, step.done && styles.stepDone)}
            />
            <div>
              <p>
                {step.title}
                <span className="visually-hidden">{step.done ? ' (concluído)' : ''}</span>
              </p>
              <p className={styles.muted}>{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
