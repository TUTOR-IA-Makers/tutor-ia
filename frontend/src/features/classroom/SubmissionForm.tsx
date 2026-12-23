import { CircleCheck } from 'lucide-react'
import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import { Button, Field } from '@/components/ui'
import type { Submission } from '@/domain'
import { CodeEditor } from './CodeEditor'
import styles from './Classroom.module.css'
import { useSubmit } from './mutations'

export const STARTER = '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n'

// The code a student is writing survives a trip to the class page and back.
// It lives in memory only: a student's code is personal data (ADR-0027), and
// the project keeps nothing of the kind in browser storage.
const drafts = new Map<string, string>()

function readDraft(activityId: string): string {
  return drafts.get(activityId) ?? STARTER
}

function saveDraft(activityId: string, source: string) {
  if (source === STARTER) drafts.delete(activityId)
  else drafts.set(activityId, source)
}

export interface SubmissionFormProps {
  activityId: string
  onSubmitted?: (submission: Submission) => void
}

export function SubmissionForm({ activityId, onSubmitted }: SubmissionFormProps) {
  const [source, setSource] = useState(() => readDraft(activityId))
  const [error, setError] = useState<string | undefined>()
  const submit = useSubmit(activityId)
  const form = useRef<HTMLFormElement>(null)

  useEffect(() => {
    saveDraft(activityId, source)
  }, [activityId, source])

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault()
    if (submit.isPending) return
    if (source.trim().length === 0) {
      setError('Escreva o programa antes de enviar.')
      return
    }
    setError(undefined)
    submit.mutate(source, {
      onSuccess: (submission) => {
        onSubmitted?.(submission)
      },
    })
  }

  return (
    <form ref={form} className={styles.submitForm} noValidate onSubmit={onSubmit}>
      <Field
        label="Resposta"
        required
        hint="Programa em C. Leia da entrada padrão e escreva na saída padrão, como nos exemplos."
        error={error}
      >
        {(field) => (
          <CodeEditor
            {...field}
            value={source}
            onChange={setSource}
            onReset={() => {
              setSource(STARTER)
            }}
            onSubmitShortcut={() => form.current?.requestSubmit()}
          />
        )}
      </Field>
      <div className={styles.submitBar}>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          icon={CircleCheck}
          isLoading={submit.isPending}
        >
          Verificar
        </Button>
        <p className={styles.muted}>
          <kbd>Tab</kbd> indenta · <kbd>Esc</kbd> solta o Tab · <kbd>Ctrl</kbd> + <kbd>Enter</kbd>{' '}
          verifica
        </p>
      </div>
    </form>
  )
}
