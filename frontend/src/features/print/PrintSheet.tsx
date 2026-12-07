import { FileInput, FileOutput } from 'lucide-react'
import { Brand, Icon } from '@/components/ui'
import { contentLabel, describeDifficulty, type Question } from '@/domain'
import { cx } from '@/lib/cx'
import styles from './PrintSheet.module.css'

export interface PrintSheetProps {
  questions: readonly Question[]
}

const STUDENT_FIELDS = ['Nome', 'Matrícula', 'Turma', 'Data'] as const

/**
 * The questions as an exercise list a student solves, in Milani's look, to
 * print or save as PDF.
 *
 * Only what a student may see: the statement and the public test cases as
 * examples. Never the solution, and never a private case, whose output is what
 * the Moodle grader checks against.
 */
export function PrintSheet({ questions }: PrintSheetProps) {
  const count = questions.length
  return (
    <article className={styles.sheet}>
      <header className={styles.header}>
        <Brand tagline />
        <div className={styles.heading}>
          <p className={styles.kicker}>Programação em C</p>
          <h1 className={styles.title}>Lista de exercícios</h1>
          <p className={styles.meta}>{count === 1 ? '1 questão' : `${String(count)} questões`}</p>
        </div>
      </header>

      <dl className={styles.student}>
        {STUDENT_FIELDS.map((field) => (
          <div key={field} className={styles.field}>
            <dt>{field}</dt>
            <dd />
          </div>
        ))}
      </dl>

      <p className={styles.instructions}>
        Para cada questão, escreva um programa em C que leia a entrada e imprima a saída{' '}
        <strong>exatamente</strong> no formato dos exemplos: mesma ordem, mesmos espaços e quebras
        de linha. Os exemplos mostram alguns casos; o seu programa deve funcionar para qualquer
        entrada válida.
      </p>

      <ol className={styles.questions}>
        {questions.map((question, index) => (
          <li key={question.id} className={styles.question}>
            <PrintedQuestion question={question} number={index + 1} />
          </li>
        ))}
      </ol>
    </article>
  )
}

function PrintedQuestion({ question, number }: { question: Question; number: number }) {
  const { statement } = question
  const examples = question.testCases.filter(({ visibility }) => visibility === 'publico')
  const titleId = `questao-${question.id}`
  return (
    <section aria-labelledby={titleId}>
      <header className={styles.questionHeader}>
        <span className={styles.number} aria-hidden="true">
          {number}
        </span>
        <div>
          <h2 id={titleId} className={styles.questionTitle}>
            <span className="visually-hidden">{`Questão ${String(number)}:`}</span> {question.title}
          </h2>
          <p className={styles.tags}>
            {contentLabel(question.contentId)} · {describeDifficulty(question.difficulty)}
          </p>
        </div>
      </header>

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

      {examples.length > 0 && (
        <div className={styles.examples}>
          <div className={cx(styles.row, styles.labels)} aria-hidden="true">
            <span />
            <span className={styles.columnLabel}>
              <Icon icon={FileInput} />
              Entrada
            </span>
            <span className={styles.columnLabel}>
              <Icon icon={FileOutput} />
              Saída
            </span>
          </div>
          <ol className={styles.exampleList} aria-label={`Exemplos da questão ${String(number)}`}>
            {examples.map((example, position) => {
              const label = String(position + 1)
              return (
                <li key={example.id} className={styles.row}>
                  <span className={styles.exampleNumber} aria-hidden="true">
                    {label}
                  </span>
                  <pre className={styles.sample} aria-label={`Entrada do exemplo ${label}`}>
                    {example.input}
                  </pre>
                  <pre className={styles.sample} aria-label={`Saída do exemplo ${label}`}>
                    {example.expectedOutput}
                  </pre>
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </section>
  )
}
