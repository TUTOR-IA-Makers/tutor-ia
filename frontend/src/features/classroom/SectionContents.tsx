import { ArrowRight, FileCode2, ListChecks } from 'lucide-react'
import { Link } from 'react-router'
import { Icon } from '@/components/ui'
import {
  activityProgress,
  formatGrade,
  unitProgress,
  type ActivitySummary,
  type Section,
  type Unit,
} from '@/domain'
import { cx } from '@/lib/cx'
import styles from './Classroom.module.css'
import { GradePill } from './GradePill'
import { MaterialRow } from './MaterialList'

const PROGRESS = {
  nova: { label: 'Não respondida', cta: 'Resolver' },
  aguardando: { label: 'Aguardando nota', cta: 'Ver' },
  avaliada: { label: 'Melhor nota', cta: 'Rever' },
} as const

export function QuestionRow({
  activity,
  number,
  teacher,
}: {
  activity: ActivitySummary
  number: number
  teacher: boolean
}) {
  const progress = activityProgress(activity)
  return (
    <li>
      <Link
        to={`/atividades/${activity.id}`}
        className={cx(styles.activity, !teacher && progress === 'nova' && styles.activityNew)}
      >
        <span className={styles.activityIcon} aria-hidden="true">
          <Icon icon={FileCode2} size="md" />
        </span>
        <span className={styles.activityBody}>
          <span className={styles.activityKicker}>Questão {number}</span>
          <span className={styles.activityTitle}>{activity.title}</span>
          {teacher && (
            <span className={styles.muted}>
              {activity.submissionCount} {activity.submissionCount === 1 ? 'envio' : 'envios'}
            </span>
          )}
        </span>
        {!teacher && (
          <span className={styles.activityStatus}>
            <span className={styles.muted}>{PROGRESS[progress].label}</span>
            {progress === 'avaliada' && <GradePill grade={activity.bestGrade} />}
          </span>
        )}
        <span className={styles.cardCta}>
          {teacher ? 'Ver notas' : PROGRESS[progress].cta} <Icon icon={ArrowRight} />
        </span>
      </Link>
    </li>
  )
}

/** A list's questions, numbered, each with the student's standing. */
export function UnitQuestions({ unit, teacher }: { unit: Unit; teacher: boolean }) {
  return (
    <ul className={styles.contents}>
      {unit.questions.map((activity, index) => (
        <QuestionRow key={activity.id} activity={activity} number={index + 1} teacher={teacher} />
      ))}
    </ul>
  )
}

/** A list as one entry of its section: how many questions, and how far the student is. */
export function UnitRow({ unit, teacher }: { unit: Unit; teacher: boolean }) {
  const { total, sent, mean } = unitProgress(unit)
  const done = total > 0 && sent === total
  return (
    <li>
      <Link
        to={`/listas/${unit.id}`}
        className={cx(styles.activity, !teacher && total > 0 && !done && styles.activityNew)}
      >
        <span className={styles.listIcon} aria-hidden="true">
          <Icon icon={ListChecks} size="md" />
        </span>
        <span className={styles.activityBody}>
          <span className={styles.activityKicker}>Lista de questões</span>
          <span className={styles.activityTitle}>{unit.title}</span>
          <span className={styles.muted}>
            {total === 0
              ? 'Sem questões ainda'
              : `${String(total)} ${total === 1 ? 'questão' : 'questões'}`}
          </span>
        </span>
        {!teacher && total > 0 && (
          <span className={styles.unitProgress}>
            <span className={styles.muted}>
              {sent} de {total} respondidas{mean !== null && ` · média ${formatGrade(mean)}`}
            </span>
            <span className={styles.meterTrack} aria-hidden="true">
              <span style={{ width: `${String((100 * sent) / total)}%` }} />
            </span>
          </span>
        )}
        <span className={styles.cardCta}>
          {teacher
            ? 'Editar'
            : total === 0
              ? 'Abrir'
              : sent === 0
                ? 'Começar'
                : done
                  ? 'Rever'
                  : 'Continuar'}{' '}
          <Icon icon={ArrowRight} />
        </span>
      </Link>
    </li>
  )
}

/** A section's items in the teacher's order: slides, links, texts and lists side by side. */
export function SectionContents({ section, teacher }: { section: Section; teacher: boolean }) {
  return (
    <ul className={styles.contents}>
      {section.items.map((item) =>
        item.kind === 'material' ? (
          <MaterialRow key={item.material.id} material={item.material} editable={teacher} />
        ) : (
          <UnitRow key={item.unit.id} unit={item.unit} teacher={teacher} />
        ),
      )}
    </ul>
  )
}
