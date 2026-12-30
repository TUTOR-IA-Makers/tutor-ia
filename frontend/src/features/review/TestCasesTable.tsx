import {
  CircleCheck,
  CircleX,
  Lock,
  Minus,
  Pencil,
  Play,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { Button, Callout, Dialog, Field, Icon, Textarea } from '@/components/ui'
import { runSummary, type TestCase } from '@/domain'
import { useRemoveTestCase, useRunTestCases, useUpdateTestCaseInput } from '@/features/questions'
import { NewTestCase } from './NewTestCase'
import { refusalDetail } from './refusal'
import { useUnsavedChanges } from './unsavedChanges'
import editor from './editor.module.css'
import styles from './TestCasesTable.module.css'

export interface TestCasesTableProps {
  questionId: string
  testCases: readonly TestCase[]
  editable: boolean
}

interface CaseDraft {
  id: string
  number: number
  input: string
}

const LOCK_HINT = 'Vem da execução da solução'

const RESULT: Record<'passed' | 'failed' | 'pending', { icon: LucideIcon; label: string }> = {
  passed: { icon: CircleCheck, label: 'Passou' },
  failed: { icon: CircleX, label: 'Falhou' },
  pending: { icon: Minus, label: 'Sem resultado' },
}

function Result({ passed }: { passed: boolean | null }) {
  const key = passed === null ? 'pending' : passed ? 'passed' : 'failed'
  const { icon, label } = RESULT[key]
  return (
    <span role="img" aria-label={label} title={label} className={styles[key]}>
      <Icon icon={icon} size="md" />
    </span>
  )
}

export function TestCasesTable({ questionId, testCases, editable }: TestCasesTableProps) {
  const run = useRunTestCases(questionId)
  const save = useUpdateTestCaseInput(questionId)
  const remove = useRemoveTestCase(questionId)
  const summary = runSummary(testCases)
  const [draft, setDraft] = useState<CaseDraft | null>(null)
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Omit<CaseDraft, 'input'> | null>(null)
  const refusal = refusalDetail(save.error)
  const original = testCases.find(({ id }) => id === draft?.id)?.input
  // One edit at a time: a row's input, or the new case.
  const busy = draft !== null || adding
  useUnsavedChanges('test-case', draft !== null && draft.input !== original)

  const close = () => {
    setDraft(null)
    save.reset()
  }
  return (
    <div className={styles.section}>
      <div className={styles.actions}>
        <p className={styles.summary} aria-live="polite">
          {summary ?? 'Ainda não executados'}
        </p>
        <Button
          variant="accent"
          icon={Play}
          isLoading={run.isPending}
          disabled={testCases.length === 0}
          onClick={() => {
            run.mutate()
          }}
        >
          {summary ? 'Executar de novo' : 'Executar casos'}
        </Button>
      </div>
      <div className={styles.scroller} tabIndex={0} role="region" aria-label="Casos de teste">
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.number}>
                #
              </th>
              <th scope="col">Entrada</th>
              <th scope="col">
                <span className={styles.withHint}>
                  Saída esperada
                  <span role="img" aria-label={LOCK_HINT} title={LOCK_HINT} className={styles.hint}>
                    <Icon icon={Lock} />
                  </span>
                </span>
              </th>
              <th scope="col">Saída obtida</th>
              <th scope="col" className={styles.time}>
                Tempo
              </th>
              <th scope="col" className={styles.result}>
                Resultado
              </th>
              {editable && (
                <th scope="col" className={styles.rowActions}>
                  <span className="visually-hidden">Ações</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {testCases.map((testCase, index) => (
              <tr key={testCase.id}>
                <td className={styles.number}>{index + 1}</td>
                <td>
                  {draft?.id === testCase.id ? (
                    <form
                      className={styles.caseEditor}
                      onSubmit={(event) => {
                        event.preventDefault()
                        save.mutate({ caseId: draft.id, input: draft.input }, { onSuccess: close })
                      }}
                    >
                      <Field
                        label={`Entrada do caso ${String(draft.number)}`}
                        hint="A saída esperada é recalculada ao salvar."
                      >
                        {(field) => (
                          <Textarea
                            {...field}
                            className={styles.inputEditor}
                            rows={3}
                            spellCheck={false}
                            value={draft.input}
                            onChange={(event) => {
                              setDraft({ ...draft, input: event.target.value })
                            }}
                          />
                        )}
                      </Field>
                      {refusal !== null && (
                        <Callout tone="danger" title="O caso não foi salvo">
                          <pre className={editor.refusal}>{refusal}</pre>
                        </Callout>
                      )}
                      <div className={editor.actions}>
                        <Button onClick={close}>Cancelar</Button>
                        <Button type="submit" variant="primary" isLoading={save.isPending}>
                          Salvar caso
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <pre className={styles.value}>{testCase.input}</pre>
                  )}
                </td>
                <td>
                  <pre className={styles.value}>{testCase.expectedOutput}</pre>
                </td>
                <td>
                  <pre className={styles.value}>{testCase.actualOutput ?? '-'}</pre>
                </td>
                <td className={styles.time}>
                  {testCase.timeMs === null ? '-' : `${String(testCase.timeMs)} ms`}
                </td>
                <td className={styles.result}>
                  <Result passed={testCase.passed} />
                </td>
                {editable && (
                  <td className={styles.rowActions}>
                    <div className={styles.rowButtons}>
                      <Button
                        icon={Pencil}
                        aria-label={`Editar a entrada do caso ${String(index + 1)}`}
                        title="Editar a entrada"
                        disabled={busy}
                        onClick={() => {
                          setDraft({ id: testCase.id, number: index + 1, input: testCase.input })
                        }}
                      />
                      <Button
                        icon={Trash2}
                        aria-label={`Remover o caso ${String(index + 1)}`}
                        title={
                          testCases.length === 1
                            ? 'A questão precisa de pelo menos um caso'
                            : 'Remover o caso'
                        }
                        disabled={busy || testCases.length === 1}
                        onClick={() => {
                          setRemoving({ id: testCase.id, number: index + 1 })
                        }}
                      />
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editable && (
        <NewTestCase
          questionId={questionId}
          caseCount={testCases.length}
          disabled={draft !== null}
          onOpenChange={setAdding}
        />
      )}
      <Dialog
        open={removing !== null}
        onClose={() => {
          setRemoving(null)
        }}
        icon={Trash2}
        title={`Remover o caso ${String(removing?.number ?? '')}?`}
        description={`A questão fica com ${String(testCases.length - 1)} ${testCases.length - 1 === 1 ? 'caso' : 'casos'} de teste.`}
        footer={
          <>
            <Button
              onClick={() => {
                setRemoving(null)
              }}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              isLoading={remove.isPending}
              onClick={() => {
                if (removing) {
                  remove.mutate(removing.id, {
                    onSettled: () => {
                      setRemoving(null)
                    },
                  })
                }
              }}
            >
              Remover caso
            </Button>
          </>
        }
      />
    </div>
  )
}
