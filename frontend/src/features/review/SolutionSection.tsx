import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { Button, Callout, CodeViewer, Field, Textarea } from '@/components/ui'
import { runSummary, type Question } from '@/domain'
import { useUpdateSolution } from '@/features/questions'
import { refusalDetail } from './refusal'
import { useUnsavedChanges } from './unsavedChanges'
import editor from './editor.module.css'
import typography from '@/styles/typography.module.css'
import styles from './SolutionSection.module.css'

export interface SolutionSectionProps {
  question: Pick<Question, 'id' | 'solution' | 'compilation' | 'testCases'>
  editable: boolean
}

export function SolutionSection({ question, editable }: SolutionSectionProps) {
  const { id, solution, compilation, testCases } = question
  const summary = runSummary(testCases) ?? undefined
  const [draft, setDraft] = useState<string | null>(null)
  const save = useUpdateSolution(id)
  const refusal = refusalDetail(save.error)
  useUnsavedChanges('solution', draft !== null && draft !== solution)

  const close = () => {
    setDraft(null)
    save.reset()
  }

  return (
    <section className={styles.section} aria-labelledby="solution-title">
      <header className={editor.header}>
        <h2 id="solution-title" className={typography.sectionTitle}>
          Solução em C
        </h2>
        {editable && solution && draft === null && (
          <Button
            icon={Pencil}
            onClick={() => {
              setDraft(solution)
            }}
          >
            Editar solução
          </Button>
        )}
      </header>
      {draft !== null ? (
        <form
          className={editor.editor}
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate(draft, { onSuccess: close })
          }}
        >
          <Field
            label="Código da solução"
            hint="Ao salvar, a solução é compilada e executada nos casos de teste. As saídas esperadas passam a ser o que ela imprimir."
            required
          >
            {(field) => (
              <Textarea
                {...field}
                className={styles.code}
                rows={18}
                spellCheck={false}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value)
                }}
              />
            )}
          </Field>
          {refusal !== null && (
            <Callout tone="danger" title="A solução não foi salva">
              Ela precisa compilar, usar só as estruturas pedidas e terminar em todos os casos.
              <pre className={editor.refusal}>{refusal}</pre>
            </Callout>
          )}
          <div className={editor.actions}>
            <Button onClick={close}>Cancelar</Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={save.isPending}
              disabled={!draft.trim()}
            >
              Salvar e recalcular
            </Button>
          </div>
        </form>
      ) : solution ? (
        <CodeViewer
          code={solution}
          filename="solucao.c"
          label="Código da solução em C"
          terminal={
            compilation && {
              command: compilation.command,
              output: compilation.message,
              succeeded: compilation.succeeded,
              ...(summary && { summary }),
            }
          }
        />
      ) : (
        <Callout tone="warning" title="Solução indisponível">
          A solução ainda não foi gerada.
        </Callout>
      )}
    </section>
  )
}
