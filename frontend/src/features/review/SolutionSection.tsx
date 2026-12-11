import { Callout, CodeViewer } from '@/components/ui'
import { runSummary, type Question } from '@/domain'
import typography from '@/styles/typography.module.css'
import styles from './SolutionSection.module.css'

export interface SolutionSectionProps {
  question: Pick<Question, 'solution' | 'compilation' | 'testCases'>
}

export function SolutionSection({ question }: SolutionSectionProps) {
  const { solution, compilation, testCases } = question
  const summary = runSummary(testCases) ?? undefined
  return (
    <section className={styles.section} aria-labelledby="solution-title">
      <h2 id="solution-title" className={typography.sectionTitle}>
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
