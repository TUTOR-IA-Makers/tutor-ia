import { Grid3x3 } from 'lucide-react'
import { useId, useState, type CSSProperties, type SyntheticEvent } from 'react'
import { Button, Disclosure, Field, Textarea } from '@/components/ui'
import type { Activity } from '@/domain'
import { cx } from '@/lib/cx'
import { describeClassroomError } from '../errors'
import { usePractice } from '../mutations'
import styles from './Journey.module.css'

/** The input as rows of a square matrix, when it is one (a 3 × 3 read one value per line, say). */
function asMatrix(input: string): string[][] | null {
  const values = input.trim().split(/\s+/)
  const side = Math.round(Math.sqrt(values.length))
  if (side < 2 || side > 6 || side * side !== values.length) return null
  if (!values.every((value) => /^-?\d+$/.test(value))) return null
  return Array.from({ length: side }, (_, row) => values.slice(row * side, (row + 1) * side))
}

type Feedback = { tone: 'right' | 'wrong'; text: string } | null

/**
 * "Explore o exemplo": predict the public example's output before writing
 * code. Optional and never graded (ADR-0029); the editor stays where it was.
 */
export function ExamplePractice({ activity }: { activity: Activity }) {
  const example = activity.examples[0]
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [feedback, setFeedback] = useState<Feedback>(null)
  const practice = usePractice(activity.id)
  const noteId = useId()
  if (!example) return null
  const matrix = asMatrix(example.input)

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    if (!answer.trim()) {
      setError('Escreva a saída que você espera.')
      return
    }
    setError(undefined)
    practice.mutate(answer, {
      onSuccess: ({ correct, firstTime }) => {
        setFeedback(
          correct
            ? {
                tone: 'right',
                text: `Isso mesmo: a saída é ${example.output.trim()}.${
                  firstTime ? ' Conquista desbloqueada: Leitura de matrizes.' : ''
                }`,
              }
            : {
                tone: 'wrong',
                text: 'Ainda não. Dica: percorra uma linha por vez e mantenha um contador para as posições que o enunciado pede.',
              },
        )
      },
      onError: (cause) => {
        setFeedback({ tone: 'wrong', text: describeClassroomError(cause).message })
      },
    })
  }

  return (
    <Disclosure summary="Explore o exemplo" icon={Grid3x3} framed>
      <form className={styles.practice} noValidate onSubmit={submit} aria-describedby={noteId}>
        <p id={noteId} className={styles.muted}>
          Prática opcional: não muda sua nota, seus envios nem as questões respondidas.
          {activity.practiced && ' Você já conquistou Leitura de matrizes aqui.'}
        </p>
        <p>Antes de programar, leia a entrada do exemplo. O que o programa deve escrever?</p>
        {matrix ? (
          <div
            className={styles.sampleGrid}
            style={{ '--columns': String(matrix.length) } as CSSProperties}
            role="img"
            aria-label={`Entrada do exemplo, uma matriz ${String(matrix.length)} por ${String(matrix.length)}: ${matrix.map((row) => row.join(' ')).join('; ')}`}
          >
            {matrix.flat().map((value, index) => (
              <span key={index} aria-hidden="true">
                {value}
              </span>
            ))}
          </div>
        ) : (
          <pre className={styles.sample} aria-label="Entrada do exemplo">
            {example.input}
          </pre>
        )}
        <Field label="Saída que você espera" required error={error}>
          {(field) => (
            <Textarea
              {...field}
              value={answer}
              rows={2}
              maxLength={10_000}
              spellCheck={false}
              className={styles.answer}
              onChange={(event) => {
                setAnswer(event.target.value)
              }}
            />
          )}
        </Field>
        <div className={styles.practiceActions}>
          <Button type="submit" variant="accent" isLoading={practice.isPending}>
            Conferir resposta
          </Button>
        </div>
        <p
          role="status"
          className={cx(
            styles.feedback,
            feedback?.tone === 'right' && styles.feedbackRight,
            feedback?.tone === 'wrong' && styles.feedbackWrong,
          )}
        >
          {feedback?.text ?? ''}
        </p>
      </form>
    </Disclosure>
  )
}
