import { FolderOpen } from 'lucide-react'
import { useId } from 'react'
import { BackLink, EmptyState } from '@/components/ui'
import { resumeFrom, type ClassroomDetail } from '@/domain'
import {
  JourneyCard,
  journeyStyles as styles,
  QuestionRow,
  ResumePanel,
  WeekSection,
} from '@/features/classroom'

function LooseActivities({ classroom }: { classroom: ClassroomDetail }) {
  const loose = classroom.activities.filter((activity) => activity.unitId === null)
  if (loose.length === 0) return null
  return (
    <section className={styles.week} aria-labelledby="outras-atividades">
      <h3 id="outras-atividades" className={styles.weekTitle}>
        Outras atividades
      </h3>
      <ul className={styles.lists}>
        {loose.map((activity, index) => (
          <QuestionRow key={activity.id} activity={activity} number={index + 1} teacher={false} />
        ))}
      </ul>
    </section>
  )
}

/** A class as the student sees it: where to pick up, the weeks, and their way through. */
export function StudentClassroomView({ classroom }: { classroom: ClassroomDetail }) {
  const weeksId = useId()
  return (
    <div className={styles.page}>
      <header className={styles.classHeader}>
        <BackLink to="/turmas">Minhas turmas</BackLink>
        <h1>{classroom.name}</h1>
        <p>Prof. {classroom.teacherName}</p>
      </header>
      <ResumePanel resume={resumeFrom([classroom])} />
      <div className={styles.columns}>
        <section className={styles.column} aria-labelledby={weeksId}>
          <div className={styles.columnHeader}>
            <h2 id={weeksId}>Atividades por semana</h2>
          </div>
          {classroom.sections.length === 0 && classroom.activities.length === 0 ? (
            <EmptyState
              icon={FolderOpen}
              title="Nada publicado ainda"
              description="Quando o professor publicar materiais e listas, eles aparecem aqui."
            />
          ) : (
            classroom.sections.map((section) => <WeekSection key={section.id} section={section} />)
          )}
          <LooseActivities classroom={classroom} />
        </section>
        <JourneyCard classroom={classroom} />
      </div>
    </div>
  )
}
