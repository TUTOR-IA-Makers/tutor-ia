import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, BookOpen, Braces, PenLine } from 'lucide-react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { Button, Callout, ErrorState, Field, LoadingState, Textarea } from '@/components/ui'
import { structureLabel, type QuestionDraft } from '@/domain'
import { describeError } from '@/lib/http'
import { questionPath, useCreateQuestion } from '@/features/questions'
import { CaseCountField } from './CaseCountField'
import { ContentPicker } from './ContentPicker'
import { DifficultyField } from './DifficultyField'
import { FormSection } from './FormSection'
import { GenerateSummary } from './GenerateSummary'
import {
  CONTEXT_MAX,
  DEFAULT_VALUES,
  generateSchema,
  TEST_CASE_HINTS_MAX,
  type GenerateFormValues,
} from './schema'
import { useStructureCatalog } from './useStructureCatalog'
import { StructuresPanel } from './StructuresPanel'
import styles from './GenerateForm.module.css'

export interface GenerateFormProps {
  defaultValues?: QuestionDraft
}

const CATALOG_FAILED = {
  title: 'Não foi possível carregar as estruturas',
  message: 'Confira sua conexão e tente novamente antes de gerar a questão.',
}

const CATALOG_EMPTY = {
  title: 'Catálogo de estruturas vazio',
  message: 'Tente carregar novamente. Se continuar vazio, avise a equipe.',
}

export function GenerateForm({ defaultValues = DEFAULT_VALUES }: GenerateFormProps) {
  const navigate = useNavigate()
  const create = useCreateQuestion()
  const catalog = useStructureCatalog()
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<GenerateFormValues>({ resolver: zodResolver(generateSchema), defaultValues })

  // Only what the summary shows: typing in the text areas must not re-render the form.
  const [contentId, difficulty, testCaseCount, structures] = useWatch({
    control,
    name: ['contentId', 'difficulty', 'testCaseCount', 'structures'],
  })

  const submit = handleSubmit((draft) => {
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
    create.mutate(draft, {
      onSuccess: ({ id }) => {
        void navigate(questionPath(id))
      },
    })
  })

  const failure = create.isError ? describeError(create.error) : null

  const catalogUnavailable = catalog.isPending || catalog.isError || !catalog.data.length
  const labelOf = (id: string) =>
    catalog.data?.find((option) => option.id === id)?.label ?? structureLabel(id)

  return (
    <form className={styles.form} noValidate onSubmit={(event) => void submit(event)}>
      <div className={styles.full}>
        <FormSection title="Conteúdo de programação" icon={BookOpen} required>
          <Controller
            control={control}
            name="contentId"
            render={({ field }) => (
              <ContentPicker
                value={field.value}
                onChange={field.onChange}
                error={errors.contentId?.message}
              />
            )}
          />
        </FormSection>
      </div>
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
      <Controller
        control={control}
        name="testCaseCount"
        render={({ field, fieldState }) => (
          <CaseCountField
            value={field.value}
            onChange={field.onChange}
            error={fieldState.error?.message}
          />
        )}
      />
      <div className={styles.full}>
        {catalogUnavailable ? (
          <FormSection title="Estruturas em C" icon={Braces}>
            {catalog.isPending ? (
              <LoadingState label="Carregando estruturas disponíveis…" />
            ) : (
              <ErrorState
                {...(catalog.isError ? CATALOG_FAILED : CATALOG_EMPTY)}
                onRetry={() => {
                  void catalog.refetch()
                }}
              />
            )}
          </FormSection>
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
      <div className={styles.full}>
        <FormSection title="Detalhes" icon={PenLine} optional>
          <div className={styles.details}>
            <Field label="Contexto do exercício" error={errors.context?.message}>
              {(field) => (
                <Controller
                  control={control}
                  name="context"
                  render={({ field: context }) => (
                    <Textarea
                      {...field}
                      {...context}
                      maxLength={CONTEXT_MAX}
                      showCount
                      placeholder="Ex.: verificar se um ano é bissexto ou calcular média ponderada"
                    />
                  )}
                />
              )}
            </Field>
            <Field label="Casos específicos" error={errors.testCaseHints?.message}>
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
          </div>
        </FormSection>
      </div>
      {failure && (
        <div className={styles.full}>
          <Callout tone="danger" title={failure.title} role="alert">
            {failure.message}
          </Callout>
        </div>
      )}
      <div className={styles.bar}>
        <GenerateSummary
          draft={{ contentId, difficulty, testCaseCount, structures }}
          labelOf={labelOf}
        />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          icon={ArrowRight}
          iconPosition="end"
          disabled={catalogUnavailable}
          isLoading={create.isPending}
        >
          Gerar questão
        </Button>
      </div>
    </form>
  )
}
