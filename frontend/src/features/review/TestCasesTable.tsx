import { CircleCheck, CircleX, Lock, Minus, Play, type LucideIcon } from 'lucide-react'
import { Button, Icon } from '@/components/ui'
import { passedCount, type TestCase } from '@/domain'
import { useRunTestCases } from '@/features/questions'
import styles from './TestCasesTable.module.css'

export interface TestCasesTableProps {
  questionId: string
  testCases: readonly TestCase[]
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

export function TestCasesTable({ questionId, testCases }: TestCasesTableProps) {
  const run = useRunTestCases(questionId)
  const executed = testCases.some((testCase) => testCase.passed !== null)
  return (
    <div className={styles.section}>
      <div className={styles.actions}>
        <p className={styles.summary} aria-live="polite">
          {executed
            ? `${String(passedCount(testCases))} de ${String(testCases.length)} passaram`
            : 'Ainda não executados'}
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
          {executed ? 'Executar de novo' : 'Executar casos'}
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
              <th scope="col" className={styles.result}>
                Resultado
              </th>
            </tr>
          </thead>
          <tbody>
            {testCases.map((testCase, index) => (
              <tr key={testCase.id}>
                <td className={styles.number}>{index + 1}</td>
                <td>
                  <pre className={styles.value}>{testCase.input}</pre>
                </td>
                <td>
                  <pre className={styles.value}>{testCase.expectedOutput}</pre>
                </td>
                <td>
                  <pre className={styles.value}>{testCase.actualOutput ?? '-'}</pre>
                </td>
                <td className={styles.result}>
                  <Result passed={testCase.passed} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
