import { CodeXml } from 'lucide-react'
import { Icon, LinkButton, ProgressBar } from '@/components/ui'
import { classroomProgress, type ClassroomDetail, type ClassroomSummary } from '@/domain'
import styles from './Journey.module.css'

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count === 1 ? one : many}`
}

/** A class on the student's home: how far they are, and the way in. */
export function StudentClassroomCard({
  summary,
  detail,
}: {
  summary: ClassroomSummary
  /** Undefined while it loads; the card shows what the summary knows. */
  detail: ClassroomDetail | undefined
}) {
  const progress = detail ? classroomProgress(detail) : null
  const titleId = `turma-${summary.id}`
  return (
    <li className={styles.card}>
      <div className={styles.cardTop}>
        <span className={styles.cardIcon} aria-hidden="true">
          <Icon icon={CodeXml} size="md" />
        </span>
        <div>
          <h3 id={titleId} className={styles.cardTitle}>
            {summary.name}
          </h3>
          <p className={styles.muted}>Prof. {summary.teacherName}</p>
        </div>
      </div>
      {progress === null ? (
        <p className={styles.muted}>Carregando o progresso…</p>
      ) : progress.total === 0 ? (
        <p className={styles.muted}>Aguardando a primeira lista.</p>
      ) : (
        <div className={styles.meter}>
          <div className={styles.meterRow}>
            <span>Questões respondidas</span>
            <strong>
              {progress.answered} de {progress.total}
            </strong>
          </div>
          <ProgressBar
            value={progress.answered}
            max={progress.total}
            label={`Questões respondidas em ${summary.name}`}
            valueText={`${String(progress.answered)} de ${String(progress.total)}`}
          />
        </div>
      )}
      <div className={styles.cardFooter}>
        <span className={styles.muted}>
          {progress
            ? `${plural(progress.lists, 'lista', 'listas')} · ${plural(progress.materials, 'material', 'materiais')}`
            : plural(summary.unitCount, 'lista', 'listas')}
        </span>
        <LinkButton to={`/turmas/${summary.id}`} aria-label={`Abrir turma ${summary.name}`}>
          Abrir turma
        </LinkButton>
      </div>
    </li>
  )
}
