import { Callout, CodeViewer } from '@/components/ui'
import { passedCount, type Question } from '@/domain'
import styles from './SolutionSection.module.css'

export interface SolutionSectionProps {
  question: Pick<Question, 'solution' | 'compilation' | 'testCases'>
}

function casesSummary(testCases: Question['testCases']): string | undefined {
  if (!testCases.some((testCase) => testCase.passed !== null)) return undefined
  return `${String(passedCount(testCases))} de ${String(testCases.length)} casos passaram`
}

export function SolutionSection({ question }: SolutionSectionProps) {
  const { solution, compilation, testCases } = question
  const summary = casesSummary(testCases)
  return (
    <section className={styles.section} aria-labelledby="solution-title">
      <h2 id="solution-title" className={styles.title}>
        Solução em C
      </h2>
      {solution ? (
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
