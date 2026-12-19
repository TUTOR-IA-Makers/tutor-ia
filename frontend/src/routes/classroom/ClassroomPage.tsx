import { FolderOpen, ListPlus, Paperclip } from 'lucide-react'
import { useParams } from 'react-router'
import { BackLink, Disclosure, EmptyState, LoadingState, PageHeader, Panel } from '@/components/ui'
import type { ClassroomDetail, Section } from '@/domain'
import {
  classroomStyles as styles,
  CreateSectionForm,
  CreateUnitForm,
  MaterialForm,
  QuestionRow,
  SectionContents,
  useClassroom,
} from '@/features/classroom'
import { RequestErrorState } from '@/features/session'
import { useDocumentTitle } from '@/lib/dom'
import { StudentClassroomView } from './StudentClassroomView'

function SectionBlock({
  section,
  teacher,
  index,
}: {
  section: Section
  teacher: boolean
  index: number
}) {
  return (
    <section className={styles.unit} aria-labelledby={`secao-${section.id}`}>
      <header className={styles.unitHeader}>
        <span className={styles.unitNumber} aria-hidden="true">
          {index + 1}
        </span>
        <div className={styles.unitHeading}>
          <h2 id={`secao-${section.id}`} className={styles.unitTitle}>
            {section.title}
          </h2>
          {section.description && <p className={styles.muted}>{section.description}</p>}
        </div>
      </header>
      {section.items.length === 0 ? (
        <p className={styles.unitEmpty}>
          {teacher
            ? 'Seção vazia: adicione slides, links ou uma lista de questões abaixo.'
            : 'Nada publicado ainda.'}
        </p>
      ) : (
        <SectionContents section={section} teacher={teacher} />
      )}
      {teacher && (
        <div className={styles.sectionAdd}>
          <Disclosure summary="Adicionar material" icon={Paperclip} framed>
            <MaterialForm sectionId={section.id} />
          </Disclosure>
          <Disclosure summary="Nova lista de questões" icon={ListPlus} framed>
            <CreateUnitForm sectionId={section.id} />
          </Disclosure>
        </div>
      )}
    </section>
  )
}

function LooseActivities({ classroom, teacher }: { classroom: ClassroomDetail; teacher: boolean }) {
  const loose = classroom.activities.filter((activity) => activity.unitId === null)
  if (loose.length === 0) return null
  return (
    <section className={styles.unit} aria-labelledby="outras-atividades">
      <header className={styles.unitHeader}>
        <div className={styles.unitHeading}>
          <h2 id="outras-atividades" className={styles.unitTitle}>
            Outras atividades
          </h2>
          <p className={styles.muted}>Publicadas antes de a turma ter listas.</p>
        </div>
      </header>
      <ul className={styles.contents}>
        {loose.map((activity, index) => (
          <QuestionRow key={activity.id} activity={activity} number={index + 1} teacher={teacher} />
        ))}
      </ul>
    </section>
  )
}

export function ClassroomPage() {
  const { id = '' } = useParams()
  const { data: classroom, error, refetch, isPending } = useClassroom(id)
  useDocumentTitle(classroom?.name ?? 'Turma')

  if (isPending) return <LoadingState label="Carregando a turma" />
  if (error) return <RequestErrorState error={error} onRetry={() => void refetch()} />

  const teacher = classroom.students !== null
  if (!teacher) return <StudentClassroomView classroom={classroom} />
  const content = (
    <div className={styles.stack}>
      {classroom.sections.length === 0 && classroom.activities.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="Nenhuma seção ainda"
          description="Crie a primeira seção ao lado (uma semana, um tema) e coloque nela slides e listas."
        />
      ) : (
        classroom.sections.map((section, index) => (
          <SectionBlock key={section.id} section={section} teacher index={index} />
        ))
      )}
      <LooseActivities classroom={classroom} teacher />
    </div>
  )

  return (
    <div className={styles.page}>
      <PageHeader
        before={<BackLink to="/turmas">Turmas</BackLink>}
        eyebrow="Turma"
        title={classroom.name}
      />
      <div className={styles.columns}>
        {content}
        <div className={styles.stack}>
          <Panel title="Código da turma" tone="primary">
            <div className={styles.stack}>
              <span className={styles.joinCode}>{classroom.joinCode}</span>
              <p className={styles.muted}>
                Os alunos criam a conta em “Criar conta”, como Aluno(a), com este código.
              </p>
            </div>
          </Panel>
          <Panel title="Nova seção" description="Uma semana ou um tema, com materiais e listas.">
            <CreateSectionForm classroomId={classroom.id} />
          </Panel>
          <Panel title={`Alunos (${String(classroom.students?.length ?? 0)})`}>
            {classroom.students?.length ? (
              <ul className={styles.list}>
                {classroom.students.map((student) => (
                  <li key={`${student.name}-${student.enrolledAt}`} className={styles.row}>
                    {student.name}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>Ninguém entrou ainda.</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}
