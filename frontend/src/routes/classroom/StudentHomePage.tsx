import { KeyRound } from 'lucide-react'
import { useId } from 'react'
import { EmptyState, LoadingState } from '@/components/ui'
import { achievements, resumeFrom } from '@/domain'
import {
  AchievementList,
  JoinClassroomButton,
  journeyStyles as styles,
  ResumePanel,
  StudentClassroomCard,
  useClassroomDetails,
  useClassrooms,
} from '@/features/classroom'
import { RequestErrorState, useCurrentTeacher } from '@/features/session'
import { useDocumentTitle } from '@/lib/dom'

/**
 * The student's home (ADR-0029): one click to the next question, then their
 * classes and what they have earned. Everything is read from the API; the
 * page keeps nothing of its own.
 */
export function StudentHomePage() {
  useDocumentTitle('Início')
  const { data: account } = useCurrentTeacher()
  const classrooms = useClassrooms()
  const details = useClassroomDetails(classrooms.data?.map((classroom) => classroom.id) ?? [])
  const classesId = useId()
  const achievementsId = useId()
  const firstName = account?.name.split(' ')[0] ?? ''

  const error = classrooms.error ?? details.error
  const loading = classrooms.isPending || details.isPending
  const summaries = classrooms.data ?? []
  const byId = new Map(details.data.map((detail) => [detail.id, detail]))

  return (
    <div className={styles.page}>
      <header className={styles.greeting}>
        <h1>{firstName ? `Olá, ${firstName}.` : 'Olá.'}</h1>
        <p>Seu espaço de prática em programação.</p>
      </header>

      {error ? (
        <RequestErrorState
          error={error}
          onRetry={() => {
            void classrooms.refetch()
            details.refetch()
          }}
        />
      ) : loading ? (
        <LoadingState label="Procurando onde você parou" />
      ) : (
        <>
          <ResumePanel
            resume={resumeFrom(details.data)}
            showClassroom={details.data.length > 1}
            linkToClassroom
          />
          <div className={styles.columns}>
            <section className={styles.column} aria-labelledby={classesId}>
              <div className={styles.columnHeader}>
                <h2 id={classesId}>Minhas turmas</h2>
                {summaries.length > 0 && <JoinClassroomButton variant="link" />}
              </div>
              {summaries.length === 0 ? (
                <EmptyState
                  icon={KeyRound}
                  title="Você ainda não está em nenhuma turma"
                  description="Peça o código da turma ao professor e use o botão Entrar com código, acima."
                />
              ) : (
                <ul className={styles.cards}>
                  {summaries.map((summary) => (
                    <StudentClassroomCard
                      key={summary.id}
                      summary={summary}
                      detail={byId.get(summary.id)}
                    />
                  ))}
                </ul>
              )}
            </section>
            <section className={styles.column} aria-labelledby={achievementsId}>
              <div className={styles.columnHeader}>
                <h2 id={achievementsId}>Suas conquistas</h2>
              </div>
              <div className={styles.card}>
                <AchievementList achievements={achievements(details.data)} />
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
