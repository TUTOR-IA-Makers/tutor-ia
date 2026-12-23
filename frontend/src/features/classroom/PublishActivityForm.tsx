import { useState, type SyntheticEvent } from 'react'
import { Button, Callout, Field, LinkButton, Select } from '@/components/ui'
import { DEFAULT_SCOPE_PENALTY, EMPTY_FILTERS, formatPercent } from '@/domain'
import { useQuestionList } from '@/features/questions'
import styles from './Classroom.module.css'
import { usePublishActivity } from './mutations'

const APPROVED = { ...EMPTY_FILTERS, status: 'APROVADA' as const }
const PENALTIES = [0, 0.25, DEFAULT_SCOPE_PENALTY, 1].map((value) => ({
  value: String(value),
  label: value === 0 ? 'Sem penalidade' : `Tira ${formatPercent(value)} da nota`,
}))

// Only approved questions are offered: the API refuses the rest anyway
// (ADR-0024 and ADR-0027), and a list of what can work is the clearer form.
export function PublishActivityForm({ unitId }: { unitId: string }) {
  const { data, isPending } = useQuestionList(APPROVED)
  const questions = data?.items ?? []
  const [questionId, setQuestionId] = useState('')
  const [penalty, setPenalty] = useState(String(DEFAULT_SCOPE_PENALTY))
  const [error, setError] = useState<string | undefined>()
  const publish = usePublishActivity(unitId)

  if (!isPending && questions.length === 0) {
    return (
      <Callout tone="info" title="Nenhuma questão aprovada ainda">
        <p>Gere e aprove uma questão na biblioteca para colocá-la nesta lista.</p>
        <LinkButton to="/gerar" variant="secondary">
          Gerar questão
        </LinkButton>
      </Callout>
    )
  }

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    if (!questionId) {
      setError('Escolha uma questão aprovada.')
      return
    }
    setError(undefined)
    publish.mutate(
      { questionId, scopePenalty: Number(penalty) },
      {
        onSuccess: () => {
          setQuestionId('')
        },
      },
    )
  }

  return (
    <form className={styles.stack} noValidate onSubmit={submit}>
      <Field label="Questão aprovada" required error={error}>
        {(field) => (
          <Select
            {...field}
            value={questionId}
            placeholder={isPending ? 'Carregando…' : 'Escolha uma questão'}
            options={questions.map((question) => ({
              value: question.id,
              label: `${question.code} · ${question.title}`,
            }))}
            onChange={(event) => {
              setQuestionId(event.target.value)
            }}
          />
        )}
      </Field>
      <Field
        label="Se o aluno usar uma estrutura proibida"
        hint="A regra fica congelada na atividade: mudar a questão depois não muda notas já dadas."
      >
        {(field) => (
          <Select
            {...field}
            value={penalty}
            options={PENALTIES}
            onChange={(event) => {
              setPenalty(event.target.value)
            }}
          />
        )}
      </Field>
      <Button type="submit" variant="primary" isLoading={publish.isPending}>
        Adicionar à lista
      </Button>
    </form>
  )
}
