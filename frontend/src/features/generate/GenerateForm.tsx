import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router'
import {
  BackLink,
  Button,
  Callout,
  Field,
  ErrorState,
  LoadingState,
  NumberStepper,
  Panel,
  Select,
  Textarea,
  useToast,
} from '@/components/ui'
import { CONTENTS, type QuestionDraft } from '@/domain'
import { describeError } from '@/lib/http'
import { questionPath, useCreateQuestion, useCreateQuestionBatch } from '@/features/questions'
import { BatchPlanPreview } from './BatchPlanPreview'
import { DifficultyField } from './DifficultyField'
import {
  CONTEXT_MAX,
  DEFAULT_QUESTION_COUNT,
  DEFAULT_VALUES,
  QUESTIONS_MAX,
  QUESTIONS_MIN,
  generateSchema,
  TEST_CASE_HINTS_MAX,
  TEST_CASES_MAX,
  TEST_CASES_MIN,
  type GenerateFormValues,
} from './schema'
import { useStructureCatalog } from './useStructureCatalog'
import { StructuresPanel } from './StructuresPanel'
import styles from './GenerateForm.module.css'

const CONTENT_OPTIONS = CONTENTS.map(({ id, label }) => ({ value: id, label }))

export interface GenerateFormProps {
  defaultValues?: QuestionDraft
}

export function GenerateForm({ defaultValues = DEFAULT_VALUES }: GenerateFormProps) {
  const navigate = useNavigate()
  const toast = useToast()
  const create = useCreateQuestion()
  const createBatch = useCreateQuestionBatch()
  const catalog = useStructureCatalog()
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<GenerateFormValues>({
    resolver: zodResolver(generateSchema),
    // The count belongs to this submit, not to the draft: it is not stored with
    // the question, so regenerating one never starts a whole batch again.
    defaultValues: { ...defaultValues, questionCount: DEFAULT_QUESTION_COUNT },
  })
  const questionCount = useWatch({ control, name: 'questionCount' })
  const structures = useWatch({ control, name: 'structures' })

  const submit = handleSubmit(({ questionCount: count, ...draft }) => {
    if (!catalog.data?.length || catalog.isError) return
    const known = new Set(catalog.data.map(({ id }) => id))
    if (
      Object.values(draft.structures)
        .flat()
        .some((id) => !known.has(id))
    ) {
      setError('structures', {
        message: 'Há uma estrutura fora do catálogo atual. Revise as seleções.',
      })
      return
    }
    if (count === 1) {
      create.mutate(draft, {
        onSuccess: ({ id }) => {
          void navigate(questionPath(id))
        },
      })
      return
    }
    // Several questions have no single progress screen; the library shows each
    // one's state and refreshes itself while any is still generating.
    createBatch.mutate(
      { draft, count },
      {
        onSuccess: ({ ids }) => {
          toast.show({
            tone: 'info',
            title: `Gerando ${String(ids.length)} questões`,
            description: 'Elas aparecem na biblioteca e são geradas uma depois da outra.',
          })
          void navigate('/biblioteca')
        },
      },
    )
  })

  const error = create.error ?? createBatch.error
  const failure = error ? describeError(error) : null

  return (
    <form className={styles.form} noValidate onSubmit={(event) => void submit(event)}>
      <div className={styles.columns}>
        <Panel title="Conteúdo e dificuldade">
          <Field label="Conteúdo de programação" required error={errors.contentId?.message}>
            {(field) => (
              <Select
                {...field}
                {...register('contentId')}
                placeholder="Escolha um conteúdo"
                options={CONTENT_OPTIONS}
              />
            )}
          </Field>
          <Controller
            control={control}
            name="difficulty"
            render={({ field, fieldState }) => (
              <DifficultyField
                value={field.value}
                onChange={field.onChange}
                error={fieldState.error?.message}
              />
            )}
          />
          <Field
            label="Quantidade de questões"
            hint="No lote, as estruturas obrigatórias são combinadas entre as questões."
            error={errors.questionCount?.message}
          >
            {(fieldProps) => (
              <Controller
                control={control}
                name="questionCount"
                render={({ field }) => (
                  <NumberStepper
                    {...fieldProps}
                    value={field.value}
                    min={QUESTIONS_MIN}
                    max={QUESTIONS_MAX}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    decrementLabel="Diminuir questões"
                    incrementLabel="Aumentar questões"
                  />
                )}
              />
            )}
          </Field>
          <Field label="Quantidade de casos de teste" error={errors.testCaseCount?.message}>
            {(fieldProps) => (
              <Controller
                control={control}
                name="testCaseCount"
                render={({ field }) => (
                  <NumberStepper
                    {...fieldProps}
                    value={field.value}
                    min={TEST_CASES_MIN}
                    max={TEST_CASES_MAX}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    decrementLabel="Diminuir casos de teste"
                    incrementLabel="Aumentar casos de teste"
                  />
                )}
              />
            )}
          </Field>
          <Field label="Casos de teste específicos" optional error={errors.testCaseHints?.message}>
            {(field) => (
              <Controller
                control={control}
                name="testCaseHints"
                render={({ field: hints }) => (
                  <Textarea
                    {...field}
                    {...hints}
                    maxLength={TEST_CASE_HINTS_MAX}
                    showCount
                    placeholder="Ex.: incluir um ano divisível por 100 que não seja bissexto"
                  />
                )}
              />
            )}
          </Field>
          <Field label="Contexto do exercício" optional error={errors.context?.message}>
            {(field) => (
              <Controller
                control={control}
                name="context"
                render={({ field: context }) => (
                  <Textarea
                    {...field}
                    {...context}
                    maxLength={CONTEXT_MAX}
                    placeholder="Ex.: verificar se um ano é bissexto ou calcular média ponderada"
                  />
                )}
              />
            )}
          </Field>
        </Panel>
        <div>
          {catalog.isPending ? (
            <LoadingState label="Carregando estruturas disponíveis…" />
          ) : catalog.isError ? (
            <ErrorState
              title="Não foi possível carregar as estruturas"
              message="Confira sua conexão e tente novamente antes de gerar a questão."
              onRetry={() => {
                void catalog.refetch()
              }}
            />
          ) : !catalog.data.length ? (
            <ErrorState
              title="Catálogo de estruturas vazio"
              message="Tente carregar novamente. Se continuar vazio, avise a equipe."
              onRetry={() => {
                void catalog.refetch()
              }}
            />
          ) : (
            <Controller
              control={control}
              name="structures"
              render={({ field, fieldState }) => (
                <StructuresPanel
                  options={catalog.data}
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
          )}
        </div>
      </div>
      {questionCount > 1 && catalog.data?.length ? (
        <BatchPlanPreview structures={structures} count={questionCount} options={catalog.data} />
      ) : null}
      {failure && (
        <Callout tone="danger" title={failure.title} role="alert">
          {failure.message}
        </Callout>
      )}
      <div className={styles.footer}>
        <BackLink to="/biblioteca">Voltar à biblioteca</BackLink>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          disabled={!catalog.data?.length || catalog.isError}
          isLoading={create.isPending || createBatch.isPending}
        >
          {questionCount > 1 ? `Gerar ${String(questionCount)} questões` : 'Gerar questão'}
        </Button>
      </div>
    </form>
  )
}
