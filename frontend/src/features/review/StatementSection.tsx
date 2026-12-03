import { FileInput, FileOutput, FileText, Pencil, SquareTerminal } from 'lucide-react'
import { useState } from 'react'
import { Button, Field, Icon, Textarea } from '@/components/ui'
import type { Statement, TestCase } from '@/domain'
import styles from './StatementSection.module.css'

export interface StatementSectionProps {
  statement: Statement
  /** The question's test cases; the first ones are shown as examples. */
  testCases: readonly TestCase[]
  editable: boolean
  saving: boolean
  onSave: (statement: Statement, onSaved: () => void) => void
}

export function StatementSection({
  statement,
  testCases,
  editable,
  saving,
  onSave,
}: StatementSectionProps) {
  const [draft, setDraft] = useState<Statement | null>(null)

  return (
    <section className={styles.section} aria-labelledby="statement-title">
      <header className={styles.header}>
        <h2 id="statement-title" className={styles.title}>
          <Icon icon={FileText} size="md" />
          Enunciado da questão
        </h2>
        {editable && !draft && (
          <Button
            icon={Pencil}
            onClick={() => {
              setDraft(statement)
            }}
          >
            Editar
          </Button>
        )}
      </header>
      {draft ? (
        <form
          className={styles.editor}
          onSubmit={(event) => {
            event.preventDefault()
            onSave(draft, () => {
              setDraft(null)
            })
          }}
        >
          <Field label="Texto do enunciado" required>
            {(field) => (
              <Textarea
                {...field}
                rows={6}
                value={draft.text}
                onChange={(event) => {
                  setDraft({ ...draft, text: event.target.value })
                }}
              />
            )}
          </Field>
          <Field label="Descrição da entrada">
            {(field) => (
              <Textarea
                {...field}
                rows={2}
                value={draft.input}
                onChange={(event) => {
                  setDraft({ ...draft, input: event.target.value })
                }}
              />
            )}
          </Field>
          <Field label="Descrição da saída">
            {(field) => (
              <Textarea
                {...field}
                rows={2}
                value={draft.output}
                onChange={(event) => {
                  setDraft({ ...draft, output: event.target.value })
                }}
              />
            )}
          </Field>
          <div className={styles.editorActions}>
            <Button
              onClick={() => {
                setDraft(null)
              }}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={saving}
              disabled={!draft.text.trim()}
            >
              Salvar enunciado
            </Button>
          </div>
        </form>
      ) : (
        <StatementBody statement={statement} examples={testCases.slice(0, EXAMPLE_COUNT)} />
      )}
    </section>
  )
}

/** How many test cases the statement shows as examples. */
export const EXAMPLE_COUNT = 3

function StatementBody({
  statement,
  examples,
}: {
  statement: Statement
  examples: readonly TestCase[]
}) {
  // The examples show what the program reads and prints, from the first cases:
  // outputs a student can trust, because they came from running the solution.
  // The model's own description of the input and output stays with the text.
  return (
    <>
      <div className={styles.text}>
        {statement.text.split(/\n{2,}/).map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        {statement.input && (
          <p>
            <strong>Entrada: </strong>
            {statement.input}
          </p>
        )}
        {statement.output && (
          <p>
            <strong>Saída: </strong>
            {statement.output}
          </p>
        )}
      </div>
      {examples.length === 0 ? (
        <p className={styles.noExamples}>
          Os exemplos de entrada e saída aparecem aqui quando os casos de teste forem gerados.
        </p>
      ) : (
        <section className={styles.examples} aria-labelledby="examples-title">
          <h3 id="examples-title" className={styles.examplesTitle}>
            <Icon icon={SquareTerminal} />
            Exemplos
          </h3>
          <div className={styles.row} aria-hidden="true">
            <span />
            <span className={styles.blockLabel}>
              <Icon icon={FileInput} />
              Entrada
            </span>
            <span className={styles.blockLabel}>
              <Icon icon={FileOutput} />
              Saída
            </span>
          </div>
          <ol className={styles.exampleList}>
            {examples.map((example, index) => {
              const number = String(index + 1)
              return (
                <li key={example.id} className={styles.row}>
                  <span className={styles.exampleNumber} aria-hidden="true">
                    {number}
                  </span>
                  <pre className={styles.sample} aria-label={`Entrada do exemplo ${number}`}>
                    {example.input}
                  </pre>
                  <pre className={styles.sample} aria-label={`Saída do exemplo ${number}`}>
                    {example.expectedOutput}
                  </pre>
                </li>
              )
            })}
          </ol>
        </section>
      )}
    </>
  )
}
