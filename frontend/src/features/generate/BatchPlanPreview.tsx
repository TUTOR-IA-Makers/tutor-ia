import { LoadingState, Panel } from '@/components/ui'
import type { StructureOption, StructureRules } from '@/domain'
import { useBatchPlan } from './useBatchPlan'
import styles from './BatchPlanPreview.module.css'

export interface BatchPlanPreviewProps {
  structures: StructureRules
  count: number
  options: readonly StructureOption[]
}

/**
 * How a batch shares out the required structures, before anything is generated.
 *
 * The plan comes from the server, which is also what generates the batch, so
 * the teacher sees exactly what will be asked of each question.
 */
export function BatchPlanPreview({ structures, count, options }: BatchPlanPreviewProps) {
  const plan = useBatchPlan(structures, count)
  const labels = new Map(options.map(({ id, label }) => [id, label]))
  const label = (id: string) => labels.get(id) ?? id

  return (
    <Panel
      title="Como o lote se divide"
      description="As estruturas obrigatórias são combinadas entre as questões, e juntas elas cobrem todas. As permitidas e proibidas valem para cada questão."
    >
      {structures.required.length === 0 ? (
        <p className={styles.note}>
          Marque as estruturas obrigatórias para ver a combinação de cada questão.
        </p>
      ) : plan.isError ? (
        <p className={styles.note}>
          Não foi possível mostrar a divisão agora. Ao gerar, o servidor divide as estruturas do
          mesmo jeito.
        </p>
      ) : !plan.data ? (
        <LoadingState label="Combinando as estruturas…" />
      ) : (
        <ol className={styles.list} aria-label="Estruturas de cada questão">
          {plan.data.map((rules, index) => (
            <li key={index} className={styles.item}>
              <span className={styles.number}>Questão {index + 1}</span>
              <span className={styles.structures}>
                {rules.required.map(label).join(' + ') || 'sem estrutura obrigatória'}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
}
