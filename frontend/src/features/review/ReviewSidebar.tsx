import {
  BookOpen,
  ChartColumn,
  Check,
  FlaskConical,
  Gauge,
  Hash,
  RotateCcw,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, Callout, Dialog, Icon, LinkButton, Spinner } from '@/components/ui'
import {
  can,
  contentLabel,
  failureSummary,
  formatRating,
  STATUS,
  type Generation,
  type Question,
} from '@/domain'
import { GenerationFailure, ResumeGenerationButton } from '@/features/progress'
import {
  ContentIcon,
  DifficultyMeter,
  QuestionStatusIcon,
  statusTone,
  useApproveQuestion,
  useDeleteQuestion,
  useGeneration,
  useRegenerateQuestion,
  useRejectQuestion,
} from '@/features/questions'
import { cx } from '@/lib/cx'
import styles from './ReviewSidebar.module.css'

export interface ReviewSidebarProps {
  question: Question
}

interface FailureSummaryProps extends ReviewSidebarProps {
  generation: { data: Generation | undefined; isPending: boolean }
}

function FailureSummary({ question, generation }: FailureSummaryProps) {
  const failed = question.status === 'FALHOU_VERIFICACAO'
  if (failed && generation.data) return <GenerationFailure generation={generation.data} />
  if (failed && generation.isPending) {
    return (
      <p className={styles.checking} role="status">
        <Spinner size="sm" />
        Buscando a etapa em que a geração parou
      </p>
    )
  }
  if (failed || question.failureReason) {
    return (
      <Callout tone="danger" title="A questão falhou na verificação">
        {failureSummary(question.failureReason) ?? 'Gere de novo para tentar outra versão.'}
      </Callout>
    )
  }
  return null
}

interface FactProps {
  icon: LucideIcon
  term: string
  children: ReactNode
}

function Fact({ icon, term, children }: FactProps) {
  return (
    <div className={styles.fact}>
      <dt className={styles.term}>
        <Icon icon={icon} />
        {term}
      </dt>
      <dd className={styles.value}>{children}</dd>
    </div>
  )
}

export function ReviewSidebar({ question }: ReviewSidebarProps) {
  const approve = useApproveQuestion(question.id)
  const reject = useRejectQuestion(question.id)
  const regenerate = useRegenerateQuestion(question.id)
  const generation = useGeneration(question.id, question.status === 'FALHOU_VERIFICACAO')
  const resumable = question.status === 'FALHOU_VERIFICACAO' && generation.data?.resumable === true
  const remove = useDeleteQuestion(question.id)
  const [confirmingReject, setConfirmingReject] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const busy = approve.isPending || reject.isPending || regenerate.isPending || remove.isPending

  return (
    <aside className={styles.sidebar} aria-label="Revisão pedagógica">
      <div className={cx(styles.status, styles[statusTone(question.status)])} aria-live="polite">
        <QuestionStatusIcon status={question.status} size="md" />
        <b>{STATUS[question.status].label}</b>
      </div>
      <FailureSummary question={question} generation={generation} />
      <dl className={styles.facts}>
        <Fact icon={BookOpen} term="Conteúdo">
          <span className={styles.contentPill}>
            <ContentIcon contentId={question.contentId} />
            {contentLabel(question.contentId)}
          </span>
        </Fact>
        <Fact icon={Gauge} term="Dificuldade">
          <DifficultyMeter
            rating={Math.round((question.difficulty.min + question.difficulty.max) / 2)}
            showRating={false}
          />
        </Fact>
        <Fact icon={ChartColumn} term="Rating">
          <span className={styles.rating}>{formatRating(question.difficulty)}</span>
        </Fact>
        <Fact icon={FlaskConical} term="Casos de teste">
          <span className={styles.countPill}>{question.testCases.length}</span>
        </Fact>
        <Fact icon={Hash} term="Código">
          <span className={styles.code}>{question.code}</span>
        </Fact>
      </dl>
      <div className={styles.actions}>
        {resumable && <ResumeGenerationButton questionId={question.id} block disabled={busy} />}
        {can(question.status, 'approve') && (
          <>
            <Button
              variant="accent"
              block
              icon={Check}
              isLoading={approve.isPending}
              disabled={busy}
              aria-describedby="approve-effect"
              onClick={() => {
                approve.mutate()
              }}
            >
              Aprovar e salvar
            </Button>
            <p id="approve-effect" className={styles.effect}>
              A questão fica pronta para exportar ao Moodle ou em PDF.
            </p>
          </>
        )}
        {can(question.status, 'regenerate') && (
          <Button
            variant={question.status === 'GERADA' ? 'ghost' : 'primary'}
            block
            icon={RotateCcw}
            isLoading={regenerate.isPending}
            disabled={busy}
            onClick={() => {
              regenerate.mutate()
            }}
          >
            {question.status === 'GERADA' ? 'Solicitar regeneração' : 'Gerar de novo'}
          </Button>
        )}
        {can(question.status, 'reject') && (
          <Button
            variant="dangerGhost"
            block
            icon={X}
            disabled={busy}
            onClick={() => {
              setConfirmingReject(true)
            }}
          >
            Rejeitar
          </Button>
        )}
        {can(question.status, 'export') && (
          <LinkButton to="/biblioteca?estado=APROVADA" variant="primary" block>
            Exportar na biblioteca
          </LinkButton>
        )}
        {can(question.status, 'delete') && (
          <Button
            variant="dangerGhost"
            block
            icon={Trash2}
            disabled={busy}
            onClick={() => {
              setConfirmingDelete(true)
            }}
          >
            Excluir questão
          </Button>
        )}
      </div>
      <Dialog
        open={confirmingDelete}
        onClose={() => {
          setConfirmingDelete(false)
        }}
        icon={Trash2}
        title="Excluir questão?"
        description="A questão sai da biblioteca e não pode ser recuperada."
        footer={
          <>
            <Button
              onClick={() => {
                setConfirmingDelete(false)
              }}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              icon={Trash2}
              isLoading={remove.isPending}
              onClick={() => {
                remove.mutate(undefined, {
                  onSettled: () => {
                    setConfirmingDelete(false)
                  },
                })
              }}
            >
              Excluir questão
            </Button>
          </>
        }
      />
      <Dialog
        open={confirmingReject}
        onClose={() => {
          setConfirmingReject(false)
        }}
        icon={X}
        title="Rejeitar questão?"
        description="A questão sai da fila de revisão. Você pode gerar uma nova versão depois."
        footer={
          <>
            <Button
              onClick={() => {
                setConfirmingReject(false)
              }}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              icon={X}
              isLoading={reject.isPending}
              onClick={() => {
                reject.mutate(undefined, {
                  onSettled: () => {
                    setConfirmingReject(false)
                  },
                })
              }}
            >
              Rejeitar questão
            </Button>
          </>
        }
      />
    </aside>
  )
}
