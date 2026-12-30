import { Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Callout, Field, Textarea } from '@/components/ui'
import { MAX_TEST_CASES } from '@/domain'
import { useAddTestCase } from '@/features/questions'
import { refusalDetail } from './refusal'
import { useUnsavedChanges } from './unsavedChanges'
import editor from './editor.module.css'
import styles from './NewTestCase.module.css'

export interface NewTestCaseProps {
  questionId: string
  caseCount: number
  /** Another edit is open in the table; one edit at a time. */
  disabled: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * "Adicionar caso": the button under the table and, once pressed, the form that
 * takes its place. Only the input is sent; the server runs the solution on it.
 */
export function NewTestCase({ questionId, caseCount, disabled, onOpenChange }: NewTestCaseProps) {
  const add = useAddTestCase(questionId)
  // The input while the form is open; null when it is closed.
  const [input, setInput] = useState<string | null>(null)
  const open = input !== null
  const full = caseCount >= MAX_TEST_CASES
  const refusal = refusalDetail(add.error)
  useUnsavedChanges('new-test-case', open && input !== '')

  // The button and the form replace each other, so the focus would be lost on
  // both swaps: it goes to the field on opening and back to the button on closing.
  const button = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open) field.current?.focus()
    else if (wasOpen.current) button.current?.focus()
    wasOpen.current = open
  }, [open])

  const toggle = (next: string | null) => {
    setInput(next)
    onOpenChange(next !== null)
  }
  const close = () => {
    toggle(null)
    add.reset()
  }

  if (input === null) {
    return (
      <div className={styles.row}>
        <Button
          ref={button}
          icon={Plus}
          disabled={disabled || full}
          title={
            full
              ? `A questão já tem ${String(MAX_TEST_CASES)} casos, o máximo`
              : 'Incluir um caso no fim da lista'
          }
          onClick={() => {
            toggle('')
          }}
        >
          Adicionar caso
        </Button>
      </div>
    )
  }

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault()
        add.mutate(input, { onSuccess: close })
      }}
    >
      <Field label="Entrada do novo caso" hint="A saída esperada vem da execução da solução.">
        {(props) => (
          <Textarea
            {...props}
            ref={field}
            className={styles.input}
            rows={3}
            spellCheck={false}
            value={input}
            onChange={(event) => {
              setInput(event.target.value)
            }}
          />
        )}
      </Field>
      {refusal !== null && (
        <Callout tone="danger" title="O caso não foi incluído" role="alert">
          <pre className={editor.refusal}>{refusal}</pre>
        </Callout>
      )}
      <div className={editor.actions}>
        <Button onClick={close}>Cancelar</Button>
        <Button type="submit" variant="primary" isLoading={add.isPending}>
          Incluir caso
        </Button>
      </div>
    </form>
  )
}
