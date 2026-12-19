import { KeyRound, Plus } from 'lucide-react'
import { EmptyState, Icon, LoadingState, PageHeader } from '@/components/ui'
import {
  ClassroomList,
  classroomStyles as styles,
  CreateClassroomForm,
  JoinClassroomButton,
  JoinClassroomForm,
  journeyStyles,
  StudentClassroomCard,
  useClassroomDetails,
  useClassrooms,
} from '@/features/classroom'
import { RequestErrorState, useCurrentTeacher } from '@/features/session'
import { useDocumentTitle } from '@/lib/dom'

/** The student's classes: the same cards as the home, and the way into another class. */
function StudentClassrooms() {
  const classrooms = useClassrooms()
  const details = useClassroomDetails(classrooms.data?.map((classroom) => classroom.id) ?? [])
  const byId = new Map(details.data.map((detail) => [detail.id, detail]))
  return (
    <div className={journeyStyles.page}>
      <div className={journeyStyles.columnHeader}>
        <div className={journeyStyles.classHeader}>
          <h1>Minhas turmas</h1>
          <p>Abra uma turma para ver as listas da semana, os materiais e o seu percurso.</p>
        </div>
        <JoinClassroomButton />
      </div>
      {classrooms.isPending ? (
        <LoadingState label="Carregando turmas" />
      ) : classrooms.error ? (
        <RequestErrorState error={classrooms.error} onRetry={() => void classrooms.refetch()} />
      ) : classrooms.data.length === 0 ? (
        <EmptyState
          icon={KeyRound}
          title="Você ainda não está em nenhuma turma"
          description="O professor fornece um código de 6 caracteres. Use Entrar com código para encontrar a sua turma."
        />
      ) : (
        <ul className={journeyStyles.cards}>
          {classrooms.data.map((summary) => (
            <StudentClassroomCard
              key={summary.id}
              summary={summary}
              detail={byId.get(summary.id)}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function AddTile({ student, first }: { student: boolean; first: boolean }) {
  return (
    <section className={styles.addTile} aria-labelledby="nova-turma">
      <span className={styles.addIcon} aria-hidden="true">
        <Icon icon={student ? KeyRound : Plus} size="md" />
      </span>
      <h2 id="nova-turma" className={styles.cardTitle}>
        {student
          ? first
            ? 'Entre na sua primeira turma'
            : 'Entrar em outra turma'
          : first
            ? 'Crie sua primeira turma'
            : 'Nova turma'}
      </h2>
      <p className={styles.muted}>
        {student
          ? 'Digite o código de 6 letras que o professor mostrou em aula.'
          : 'Depois, mostre o código da turma para os alunos se cadastrarem.'}
      </p>
      {student ? <JoinClassroomForm /> : <CreateClassroomForm />}
    </section>
  )
}

export function ClassroomsPage() {
  const { data: account } = useCurrentTeacher()
  const student = account?.role === 'aluno'
  useDocumentTitle(student ? 'Minhas turmas' : 'Turmas')
  // Wait for the role, so a student never sees the teacher's page flash by.
  if (!account) return <LoadingState label="Carregando turmas" />
  if (student) return <StudentClassrooms />
  return <TeacherClassrooms />
}

function TeacherClassrooms() {
  const { data: account } = useCurrentTeacher()
  const student = account?.role === 'aluno'
  const { data: classrooms, error, refetch, isPending } = useClassrooms()

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow={account ? `Olá, ${account.name.split(' ')[0] ?? ''}` : undefined}
        title={student ? 'Minhas turmas' : 'Turmas'}
        description={
          student
            ? 'Escolha uma turma para ver as atividades, enviar seu código e acompanhar as notas.'
            : 'Publique questões aprovadas para uma turma e acompanhe as notas.'
        }
      />
      {isPending ? (
        <LoadingState label="Carregando turmas" />
      ) : error ? (
        <RequestErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <ClassroomList classrooms={classrooms}>
          {account && <AddTile student={student} first={classrooms.length === 0} />}
        </ClassroomList>
      )}
    </div>
  )
}
