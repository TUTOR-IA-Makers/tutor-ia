import { ArrowLeft, ArrowRight, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import {
  BackLink,
  Disclosure,
  Icon,
  LinkButton,
  LoadingState,
  PageHeader,
  Panel,
} from '@/components/ui'
import { activityProgress, formatGrade, hasMatrixPractice, type Activity } from '@/domain'
import {
  ActivityStatement,
  ExamplePractice,
  classroomStyles as styles,
  GradePill,
  QuestionNav,
  SubmissionForm,
  SubmissionResult,
  SubmissionStateBadge,
  useActivity,
  useSubmission,
  useUnit,
} from '@/features/classroom'
import { RequestErrorState } from '@/features/session'
import { useDocumentTitle } from '@/lib/dom'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

function Attempts({ activity }: { activity: Activity }) {
  const total = activity.submissions.length
  if (total === 0) return null
  return (
    <Disclosure summary={`Envios anteriores (${String(total)})`} framed>
      <ul className={styles.attempts}>
        {activity.submissions.map((submission, index) => (
          <li key={submission.id}>
            <Link to={`/envios/${submission.id}`} className={styles.attempt}>
              <span className={styles.attemptName}>
                Envio {total - index}
                <span className={styles.muted}>{formatDate(submission.submittedAt)}</span>
              </span>
              <SubmissionStateBadge state={submission.state} />
              <GradePill grade={submission.grade} />
              <Icon icon={ChevronRight} />
            </Link>
          </li>
        ))}
      </ul>
    </Disclosure>
  )
}

function LatestResult({ id, focus }: { id: string; focus: boolean }) {
  const { data: submission, error, refetch, isPending } = useSubmission(id)
  const anchor = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (focus) anchor.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [focus, id])

  return (
    <div ref={anchor} className={styles.stack}>
      <div className={styles.latestHeader}>
        <h2 className={styles.sectionTitle}>Resultado da última verificação</h2>
        <Link to={`/envios/${id}`}>Ver código enviado</Link>
      </div>
      {isPending ? (
        <LoadingState label="Carregando a correção" />
      ) : error ? (
        <RequestErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <SubmissionResult submission={submission} />
      )}
    </div>
  )
}

function ClassResults({ activity }: { activity: Activity }) {
  const rows = activity.results ?? []
  if (rows.length === 0) return <p className={styles.muted}>Nenhum aluno na turma ainda.</p>
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Aluno</th>
            <th scope="col">Envios</th>
            <th scope="col">Melhor nota</th>
            <th scope="col">Último envio</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.studentName}>
              <th scope="row">{row.studentName}</th>
              <td>{row.submissionCount}</td>
              <td>
                <GradePill grade={row.bestGrade} />
              </td>
              <td>
                {row.lastSubmissionId && row.lastState ? (
                  <Link to={`/envios/${row.lastSubmissionId}`}>
                    <SubmissionStateBadge state={row.lastState} />
                  </Link>
                ) : (
                  <span className={styles.muted}>Não enviou</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function InfoCard({ activity, number }: { activity: Activity; number: number | null }) {
  const teacher = activity.results !== null
  const grades = activity.submissions.map((s) => s.grade).filter((grade) => grade !== null)
  const best = grades.length ? Math.max(...grades) : null
  const progress = activityProgress({
    id: activity.id,
    unitId: activity.unitId,
    title: activity.title,
    publishedAt: activity.publishedAt,
    required: activity.structures.required,
    practiced: activity.practiced,
    submissionCount: activity.submissions.length,
    bestGrade: best,
  })
  return (
    <div className={styles.infoCard}>
      <p className={styles.infoNumber}>
        Questão <strong>{number ?? '—'}</strong>
      </p>
      {teacher ? (
        <p className={styles.muted}>
          {(activity.results ?? []).filter((row) => row.submissionCount > 0).length} de{' '}
          {(activity.results ?? []).length} alunos enviaram
        </p>
      ) : (
        <>
          <p className={styles.muted}>
            {progress === 'nova'
              ? 'Não respondida'
              : `${String(activity.submissions.length)} ${activity.submissions.length === 1 ? 'envio' : 'envios'}`}
          </p>
          <p className={styles.infoGrade}>
            {best === null ? (
              <span className={styles.muted}>Não avaliada</span>
            ) : (
              <>
                <span className={styles.muted}>Melhor nota</span>
                <GradePill grade={best} />
              </>
            )}
          </p>
          <p className={styles.muted}>Vale 10,0 · conta a melhor</p>
        </>
      )}
    </div>
  )
}

export function ActivityPage() {
  const { id = '' } = useParams()
  const { data: activity, error, refetch, isPending } = useActivity(id)
  const { data: unit } = useUnit(activity?.unitId ?? null)
  // Which question it was sent for, so moving to another question shows that one's result.
  const [justSent, setJustSent] = useState<{ activityId: string; id: string } | null>(null)
  useDocumentTitle(activity?.title ?? 'Questão')

  if (isPending) return <LoadingState label="Carregando a questão" />
  if (error) return <RequestErrorState error={error} onRetry={() => void refetch()} />

  const teacher = activity.results !== null
  const questions = unit?.questions ?? []
  const index = questions.findIndex((question) => question.id === activity.id)
  const previous = index > 0 ? questions[index - 1] : undefined
  const next = index >= 0 ? questions[index + 1] : undefined
  const sentHere = justSent?.activityId === activity.id ? justSent.id : null
  const latest = sentHere ?? activity.submissions[0]?.id ?? null

  return (
    <div className={styles.page}>
      <PageHeader
        before={
          activity.unitId ? (
            <BackLink to={`/listas/${activity.unitId}`}>{activity.unitTitle ?? 'Lista'}</BackLink>
          ) : (
            <BackLink to={`/turmas/${activity.classroomId}`}>{activity.classroomName}</BackLink>
          )
        }
        eyebrow={activity.classroomName}
        title={activity.title}
      />
      <div className={styles.quiz}>
        <aside className={styles.quizSide}>
          <InfoCard activity={activity} number={index >= 0 ? index + 1 : null} />
          {unit && questions.length > 0 && (
            <QuestionNav
              unit={unit}
              questions={questions}
              currentId={activity.id}
              student={!teacher}
            />
          )}
        </aside>
        <div className={styles.quizMain}>
          <section className={styles.questionBox} aria-label="Enunciado e resposta">
            <ActivityStatement activity={activity} />
            {!teacher && hasMatrixPractice(activity.structures) && (
              <ExamplePractice activity={activity} />
            )}
            {!teacher && (
              <SubmissionForm
                key={activity.id}
                activityId={activity.id}
                onSubmitted={(submission) => {
                  setJustSent({ activityId: activity.id, id: submission.id })
                }}
              />
            )}
          </section>

          {teacher ? (
            <Panel
              title="Notas da turma"
              description={`Média das melhores notas: ${formatGrade(
                (() => {
                  const grades = (activity.results ?? [])
                    .map((row) => row.bestGrade)
                    .filter((grade) => grade !== null)
                  return grades.length
                    ? grades.reduce((sum, grade) => sum + grade, 0) / grades.length
                    : null
                })(),
              )}`}
            >
              <ClassResults activity={activity} />
            </Panel>
          ) : (
            <>
              {latest && <LatestResult id={latest} focus={latest === sentHere} />}
              <Attempts activity={activity} />
            </>
          )}

          {(previous ?? next) && (
            <nav className={styles.pager} aria-label="Outras questões da lista">
              {previous ? (
                <LinkButton to={`/atividades/${previous.id}`} icon={ArrowLeft}>
                  Questão anterior
                </LinkButton>
              ) : (
                <span />
              )}
              {next && (
                <LinkButton to={`/atividades/${next.id}`} variant="primary">
                  Próxima questão <Icon icon={ArrowRight} />
                </LinkButton>
              )}
            </nav>
          )}
        </div>
      </div>
    </div>
  )
}
