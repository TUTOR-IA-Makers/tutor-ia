import { CheckCheck, Flag, KeyRound, Play, Sparkles } from 'lucide-react'
import { useId } from 'react'
import { Icon, LinkButton } from '@/components/ui'
import { cx } from '@/lib/cx'
import { formatGrade, hasMatrixPractice, type Resume } from '@/domain'
import { JoinClassroomButton } from './JoinClassroomButton'
import styles from './Journey.module.css'

const MATRIX = [
  [2, 4, 2],
  [1, 2, 7],
  [9, 6, 2],
]

/** Decorative: a 3 × 3 matrix on two sheets for a matrix question, a few lines of C otherwise. */
function Illustration({ matrix }: { matrix: boolean }) {
  return (
    <div className={styles.illustration} aria-hidden="true">
      <span className={cx(styles.paper, styles.paperBack)} />
      <span className={cx(styles.paper, styles.paperMiddle)} />
      <div className={styles.sheet}>
        {matrix ? (
          <>
            <span>matriz[3][3]</span>
            <div className={styles.grid}>
              {MATRIX.flat().map((value, index) => (
                <span key={index} className={cx(styles.cell, value === 2 && styles.cellHit)}>
                  {value}
                </span>
              ))}
            </div>
          </>
        ) : (
          <>
            <p className={styles.codeLine}>int main(void) {'{'}</p>
            <p className={styles.codeLine}> int n;</p>
            <p className={styles.codeLine}> scanf(&quot;%d&quot;, &amp;n);</p>
            <p className={styles.codeLine}> printf(&quot;%d\n&quot;, n);</p>
            <p className={styles.codeLine}>{'}'}</p>
          </>
        )}
      </div>
      <span className={styles.indexTag}>{matrix ? '[i][j]' : 'main()'}</span>
    </div>
  )
}

function sectionLabel(title: string): string {
  return title.replace(/\s+[—–-]\s+/, ' · ')
}

/**
 * "Continue de onde parou": one click from the home, or the top of a class,
 * to the question the list's own "Continuar" would open (ADR-0029).
 */
export function ResumePanel({
  resume,
  showClassroom = false,
  linkToClassroom = false,
}: {
  resume: Resume
  /** Name the class too, when the student has more than one. */
  showClassroom?: boolean
  /** Offer "Abrir turma" while a class waits for its first list. */
  linkToClassroom?: boolean
}) {
  const titleId = useId()

  if (resume.kind === 'sem-turma') {
    return (
      <section className={styles.resume} aria-labelledby={titleId}>
        <div className={styles.resumeText}>
          <p className={styles.resumeEyebrow}>
            <Icon icon={KeyRound} /> Primeiro acesso
          </p>
          <h2 id={titleId} className={styles.resumeTitle}>
            Entre na sua turma
          </h2>
          <p className={styles.resumeContext}>
            O professor fornece um código de 6 caracteres, como K7QM2P. Com ele, as listas e os
            materiais da turma aparecem aqui.
          </p>
          <JoinClassroomButton className={styles.resumeAction} />
        </div>
        <Illustration matrix={false} />
      </section>
    )
  }

  if (resume.kind === 'aguardando') {
    return (
      <section className={styles.resume} aria-labelledby={titleId}>
        <div className={styles.resumeText}>
          <p className={styles.resumeEyebrow}>
            <Icon icon={Flag} /> {resume.classroom.name}
          </p>
          <h2 id={titleId} className={styles.resumeTitle}>
            Aguardando a primeira lista
          </h2>
          <p className={styles.resumeContext}>
            Quando o professor publicar uma lista, ela aparece aqui. Os materiais já publicados
            continuam na turma.
          </p>
          {linkToClassroom && (
            <LinkButton
              to={`/turmas/${resume.classroom.id}`}
              size="lg"
              className={styles.resumeAction}
            >
              Abrir turma
            </LinkButton>
          )}
        </div>
        <Illustration matrix={false} />
      </section>
    )
  }

  const { question, unit, section, classroom, position } = resume
  const context = [
    showClassroom ? classroom.name : null,
    sectionLabel(section.title),
    `Questão ${String(position)} de ${String(unit.questions.length)}`,
  ]
    .filter(Boolean)
    .join(' · ')
  const copy = {
    continuar: { eyebrow: 'Continue de onde parou', icon: Flag, action: 'Continuar questão' },
    comecar: { eyebrow: 'Comece por aqui', icon: Sparkles, action: 'Começar questão' },
    rever: { eyebrow: 'Tudo respondido', icon: CheckCheck, action: 'Rever questões' },
  }[resume.kind]

  return (
    <section className={styles.resume} aria-labelledby={titleId}>
      <div className={styles.resumeText}>
        <p className={styles.resumeEyebrow}>
          <Icon icon={copy.icon} /> {copy.eyebrow}
        </p>
        <h2 id={titleId} className={styles.resumeTitle}>
          {question.title}
        </h2>
        <p className={styles.resumeContext}>{context}</p>
        {resume.kind === 'rever' && (
          <p className={styles.resumeContext}>
            Você respondeu todas as questões publicadas. Esta tem a sua menor nota (
            {formatGrade(question.bestGrade)}); um novo envio pode melhorá-la.
          </p>
        )}
        <LinkButton
          to={resume.kind === 'rever' ? `/listas/${unit.id}` : `/atividades/${question.id}`}
          size="lg"
          {...(resume.kind === 'rever' ? {} : { icon: Play })}
          className={styles.resumeAction}
        >
          {copy.action}
        </LinkButton>
      </div>
      <Illustration matrix={hasMatrixPractice(question)} />
    </section>
  )
}
