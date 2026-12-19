import { Ban, CircleCheck, Info } from 'lucide-react'
import { Icon } from '@/components/ui'
import { formatPercent, structureLabel, type Activity } from '@/domain'
import styles from './Classroom.module.css'

/** The statement as the student reads it. The page decides the frame around it. */
export function ActivityStatement({ activity }: { activity: Activity }) {
  const { required, forbidden } = activity.structures
  const hiddenCount = activity.caseCount - activity.examples.length
  return (
    <article className={styles.statement}>
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Enunciado</h2>
        <p className={styles.prose}>{activity.statement}</p>
      </section>

      {(activity.inputDescription || activity.outputDescription) && (
        <div className={styles.ioSpec}>
          {activity.inputDescription && (
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>Entrada</h2>
              <p className={styles.prose}>{activity.inputDescription}</p>
            </section>
          )}
          {activity.outputDescription && (
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>Saída</h2>
              <p className={styles.prose}>{activity.outputDescription}</p>
            </section>
          )}
        </div>
      )}

      {activity.examples.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Por exemplo</h2>
          <div className={styles.tableWrap}>
            <table className={styles.examplesTable}>
              <thead>
                <tr>
                  <th scope="col">Entrada</th>
                  <th scope="col">Saída esperada</th>
                </tr>
              </thead>
              <tbody>
                {activity.examples.map((example, index) => (
                  <tr key={index}>
                    <td>
                      <pre>{example.input}</pre>
                    </td>
                    <td>
                      <pre>{example.output}</pre>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(required.length > 0 || forbidden.length > 0) && (
        <section className={styles.rules}>
          <h2 className={styles.sectionTitle}>Regras de estrutura</h2>
          <ul className={styles.checks}>
            {required.map((id) => (
              <li key={`r-${id}`}>
                <Icon icon={CircleCheck} className={styles.ok} />
                <span>
                  Use <strong>{structureLabel(id)}</strong>
                </span>
              </li>
            ))}
            {forbidden.map((id) => (
              <li key={`f-${id}`}>
                <Icon icon={Ban} className={styles.fail} />
                <span>
                  Não use <strong>{structureLabel(id)}</strong>
                </span>
              </li>
            ))}
          </ul>
          <p className={styles.muted}>
            {activity.scopePenalty > 0
              ? `Quebrar uma dessas regras tira ${formatPercent(activity.scopePenalty)} da nota.`
              : 'As regras são verificadas, mas não mudam a nota.'}
          </p>
        </section>
      )}

      <p className={styles.note}>
        <Icon icon={Info} />
        <span>
          A nota vem de {activity.caseCount} casos de teste
          {hiddenCount > 0
            ? `: os ${String(activity.examples.length)} exemplos acima e mais ${String(hiddenCount)} ocultos`
            : ''}
          . Vale a sua melhor nota, e nenhuma inteligência artificial participa dela.
        </span>
      </p>
    </article>
  )
}
