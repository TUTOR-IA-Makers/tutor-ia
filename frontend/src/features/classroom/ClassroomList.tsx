import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '@/components/ui'
import type { ClassroomSummary } from '@/domain'
import styles from './Classroom.module.css'

function initials(name: string): string {
  const words = name.split(/[\s—–-]+/).filter((word) => /^[\p{L}\p{N}]/u.test(word))
  return words
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')
}

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count === 1 ? one : many}`
}

export interface ClassroomListProps {
  classrooms: readonly ClassroomSummary[]
  /** One more tile at the end: joining or creating a class. */
  children?: ReactNode
}

export function ClassroomList({ classrooms, children }: ClassroomListProps) {
  return (
    <ul className={styles.grid}>
      {classrooms.map((classroom) => {
        const teacher = classroom.studentCount !== null
        return (
          <li key={classroom.id}>
            <Link to={`/turmas/${classroom.id}`} className={styles.card}>
              <span className={styles.cardBadge} aria-hidden="true">
                {initials(classroom.name)}
              </span>
              <span className={styles.cardBody}>
                <span className={styles.cardTitle}>{classroom.name}</span>
                <span className={styles.muted}>
                  {teacher
                    ? plural(classroom.studentCount ?? 0, 'aluno', 'alunos')
                    : `Prof. ${classroom.teacherName}`}
                </span>
              </span>
              <span className={styles.cardFooter}>
                <span className={styles.muted}>
                  {plural(classroom.activityCount, 'atividade', 'atividades')}
                  {classroom.joinCode && (
                    <>
                      {' · código '}
                      <span className={styles.code}>{classroom.joinCode}</span>
                    </>
                  )}
                </span>
                <span className={styles.cardCta}>
                  Abrir <Icon icon={ArrowRight} />
                </span>
              </span>
            </Link>
          </li>
        )
      })}
      {children && <li>{children}</li>}
    </ul>
  )
}
