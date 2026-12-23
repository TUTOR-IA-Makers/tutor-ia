import { ArrowRight, ClipboardList } from 'lucide-react'
import { useParams } from 'react-router'
import {
  BackLink,
  EmptyState,
  Icon,
  LinkButton,
  LoadingState,
  PageHeader,
  Panel,
} from '@/components/ui'
import { formatGrade, unitProgress, type Unit } from '@/domain'
import {
  classroomStyles as styles,
  PublishActivityForm,
  UnitQuestions,
  useUnit,
} from '@/features/classroom'
import { RequestErrorState, useCurrentTeacher } from '@/features/session'
import { useDocumentTitle } from '@/lib/dom'

function StudentProgress({ unit }: { unit: Unit }) {
  const { total, sent, mean } = unitProgress(unit)
  if (total === 0) return null
  const next = unit.questions.find((question) => question.submissionCount === 0)
  const first = unit.questions[0]
  const target = next ?? first
  return (
    <section className={styles.progressCard} aria-label="Seu progresso na lista">
      <div className={styles.progressText}>
        <p className={styles.progressFigure}>
          {sent} <span className={styles.statOf}>de {total} questões respondidas</span>
        </p>
        <div
          className={styles.meterTrack}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={sent}
          aria-label="Questões respondidas"
        >
          <span style={{ width: `${String((100 * sent) / total)}%` }} />
        </div>
        <p className={styles.muted}>Média das suas melhores notas: {formatGrade(mean)}</p>
      </div>
      {target && (
        <LinkButton to={`/atividades/${target.id}`} variant="primary" size="lg">
          {sent === 0 ? 'Começar a lista' : next ? 'Continuar' : 'Rever as questões'}{' '}
          <Icon icon={ArrowRight} />
        </LinkButton>
      )}
    </section>
  )
}

export function UnitPage() {
  const { id = '' } = useParams()
  const { data: unit, error, refetch, isPending } = useUnit(id)
  const { data: account } = useCurrentTeacher()
  useDocumentTitle(unit?.title ?? 'Lista')

  if (isPending) return <LoadingState label="Carregando a lista" />
  if (error) return <RequestErrorState error={error} onRetry={() => void refetch()} />

  const teacher = account?.role === 'professor'
  return (
    <div className={styles.page}>
      <PageHeader
        before={<BackLink to={`/turmas/${unit.classroomId}`}>{unit.classroomName}</BackLink>}
        eyebrow={unit.sectionTitle || 'Lista'}
        title={unit.title}
        description={unit.description || undefined}
      />
      {account && !teacher && <StudentProgress unit={unit} />}
      <div className={teacher ? styles.columns : undefined}>
        <Panel title="Questões">
          {unit.questions.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="Lista vazia"
              description={
                teacher
                  ? 'Adicione questões aprovadas ao lado.'
                  : 'O professor ainda não colocou questões nesta lista.'
              }
            />
          ) : (
            <UnitQuestions unit={unit} teacher={teacher} />
          )}
        </Panel>
        {teacher && (
          <Panel title="Adicionar questão" description="Entra no fim da lista.">
            <PublishActivityForm unitId={unit.id} />
          </Panel>
        )}
      </div>
    </div>
  )
}
