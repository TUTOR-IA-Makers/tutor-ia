import { CircleCheck, CircleX, Clock, EyeOff, TriangleAlert } from 'lucide-react'
import { useId, type CSSProperties, type ReactNode } from 'react'
import { Callout, Icon, Spinner } from '@/components/ui'
import {
  formatGrade,
  formatPercent,
  gradeTone,
  isPending,
  structureLabel,
  type CaseResult,
  type Submission,
} from '@/domain'
import { cx } from '@/lib/cx'
import styles from './Classroom.module.css'

function Card({
  title,
  className,
  children,
}: {
  title: ReactNode
  className?: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <section className={cx(styles.resultCard, className)} aria-labelledby={id}>
      <h2 id={id} className={styles.resultTitle}>
        {title}
      </h2>
      {children}
    </section>
  )
}

const STEPS = ['Na fila', 'Compilando e testando', 'Nota'] as const

function Progress({ submission }: { submission: Submission }) {
  const current = submission.state === 'ENFILEIRADA' ? 0 : 1
  return (
    <Card title="Corrigindo o envio">
      <p role="status" className={styles.statusLine}>
        <Spinner />
        {current === 0 ? 'Na fila de correção…' : 'Compilando e executando os casos de teste…'}
      </p>
      <ol className={styles.steps}>
        {STEPS.map((step, index) => (
          <li
            key={step}
            className={cx(
              styles.step,
              index < current && styles.stepDone,
              index === current && styles.stepCurrent,
            )}
          >
            {step}
          </li>
        ))}
      </ol>
      <p className={styles.muted}>Costuma levar poucos segundos. Pode continuar nesta página.</p>
    </Card>
  )
}

function headline(submission: Submission): string {
  if (submission.compiled === false) return 'O programa não compilou'
  const grade = submission.grade ?? 0
  if (grade >= 10) return 'Tudo certo!'
  if (grade >= 7) return 'Muito bom'
  if (grade >= 5) return 'Quase lá'
  return 'Ainda não'
}

function Output({ label, text }: { label: string; text: string | null }) {
  return (
    <div className={styles.io}>
      <span className={styles.ioLabel}>{label}</span>
      <pre className={styles.pre}>{text === '' ? '(vazio)' : text}</pre>
    </div>
  )
}

/** Why a case passed or not, in the words and icon the student sees. */
function caseVerdict(item: CaseResult) {
  if (item.passed) return { status: 'Passou', icon: CircleCheck }
  if (item.timedOut) return { status: 'Tempo esgotado', icon: Clock }
  if (item.crashed) return { status: 'Erro de execução', icon: TriangleAlert }
  return { status: 'Não passou', icon: CircleX }
}

function CaseItem({ item }: { item: CaseResult }) {
  const { status, icon } = caseVerdict(item)
  const title = (
    <>
      <Icon icon={icon} className={item.passed ? styles.ok : styles.fail} />
      <span className={styles.caseName}>Caso {item.number}</span>
      {item.visibility === 'privado' && (
        <span className={styles.hiddenTag}>
          <Icon icon={EyeOff} /> oculto
        </span>
      )}
      <span className={cx(styles.caseStatus, item.passed ? styles.ok : styles.fail)}>{status}</span>
    </>
  )
  return (
    <li className={styles.caseRow}>
      <details className={styles.caseDetails} open={!item.passed}>
        <summary className={styles.caseSummary}>{title}</summary>
        <div className={styles.ioGrid}>
          <Output label="Entrada" text={item.input} />
          <Output label="Saída esperada" text={item.expectedOutput} />
          <Output label="Sua saída" text={item.actualOutput} />
        </div>
      </details>
    </li>
  )
}

/** The cases a student may not see, as one line of verdicts instead of a row each. */
function HiddenCases({ cases }: { cases: CaseResult[] }) {
  const passed = cases.filter((item) => item.passed).length
  return (
    <div className={styles.hiddenCases}>
      <p className={styles.hiddenSummary}>
        <Icon icon={EyeOff} />
        <span>
          <strong>
            Casos ocultos: {passed} de {cases.length} passaram.
          </strong>{' '}
          <span className={styles.muted}>Deles você vê só o resultado, não a entrada.</span>
        </span>
      </p>
      <ul className={styles.verdicts}>
        {cases.map((item) => {
          const { status, icon } = caseVerdict(item)
          return (
            <li
              key={item.number}
              className={cx(styles.verdict, item.passed ? styles.verdictOk : styles.verdictFail)}
              aria-label={`Caso ${String(item.number)} (oculto): ${status}`}
              title={status}
            >
              <Icon icon={icon} />
              {item.number}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function SubmissionResult({ submission }: { submission: Submission }) {
  const scoreId = useId()
  if (isPending(submission.state)) return <Progress submission={submission} />

  if (submission.state === 'FALHA_INFRA') {
    return (
      <Callout tone="warning" title="Não foi possível corrigir agora" role="alert">
        {submission.failureReason}
      </Callout>
    )
  }

  const grade = submission.grade ?? 0
  const tone = gradeTone(grade)
  const passed = submission.passedCount ?? 0
  const total = submission.caseCount ?? 0
  const broken = submission.scope.filter((check) => !check.satisfied)
  return (
    <div className={styles.stack}>
      <section
        className={cx(styles.resultCard, styles.score, styles[tone])}
        aria-labelledby={scoreId}
      >
        <div
          className={styles.ring}
          style={{ '--value': `${String(grade * 10)}%` } as CSSProperties}
        >
          <span className={styles.ringValue}>{formatGrade(submission.grade)}</span>
          <span className={styles.ringScale}>/ 10</span>
        </div>
        <div className={styles.scoreText}>
          <h2 id={scoreId} className={styles.resultTitle}>
            {headline(submission)}
          </h2>
          {submission.compiled === false ? (
            <p className={styles.muted}>
              Nenhum caso foi executado. Veja a mensagem do compilador abaixo, corrija e envie de
              novo.
            </p>
          ) : (
            <>
              <p className={styles.muted}>
                {String(passed)} de {String(total)} casos de teste corretos
                {submission.scopePenaltyApplied
                  ? `, com ${formatPercent(submission.scopePenaltyApplied)} a menos pelas regras de estrutura.`
                  : '.'}
              </p>
              <div
                className={styles.meter}
                role="img"
                aria-label={`${String(passed)} de ${String(total)} casos corretos`}
              >
                <span style={{ width: total ? `${String((100 * passed) / total)}%` : '0%' }} />
              </div>
            </>
          )}
        </div>
      </section>

      {submission.compiled === false && (
        <Card title="Mensagem do compilador">
          <pre className={styles.pre}>{submission.compilerOutput}</pre>
        </Card>
      )}

      {submission.scope.length > 0 && (
        <Card title="Regras de estrutura">
          {broken.length > 0 && (
            <p className={styles.warningLine}>
              <Icon icon={TriangleAlert} /> Uma regra não foi respeitada: por isso a nota teve
              desconto.
            </p>
          )}
          <ul className={styles.checks}>
            {submission.scope.map((check) => (
              <li key={`${check.rule}-${check.structureId}`}>
                <Icon
                  icon={check.satisfied ? CircleCheck : CircleX}
                  className={check.satisfied ? styles.ok : styles.fail}
                />
                <span>
                  {check.rule === 'required' ? 'Usar' : 'Não usar'}{' '}
                  <strong>{structureLabel(check.structureId)}</strong>
                  <span className={styles.muted}> · {check.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {submission.cases.length > 0 && (
        <Card title="Casos de teste">
          {submission.cases.some((item) => item.input !== null) && (
            <ul className={styles.cases}>
              {submission.cases
                .filter((item) => item.input !== null)
                .map((item) => (
                  <CaseItem key={item.number} item={item} />
                ))}
            </ul>
          )}
          {submission.cases.some((item) => item.input === null) && (
            <HiddenCases cases={submission.cases.filter((item) => item.input === null)} />
          )}
        </Card>
      )}
    </div>
  )
}
