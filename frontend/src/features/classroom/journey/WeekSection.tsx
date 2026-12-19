import { ListChecks, Paperclip } from 'lucide-react'
import { Disclosure, Icon, LinkButton } from '@/components/ui'
import {
  formatGrade,
  unitProgress,
  unitState,
  type Material,
  type Section,
  type Unit,
  type UnitState,
} from '@/domain'
import { cx } from '@/lib/cx'
import { MaterialList } from '../MaterialList'
import styles from './Journey.module.css'

const STATE: Record<UnitState, { label: string; action: string; className?: string | undefined }> =
  {
    vazia: { label: 'Sem questões ainda', action: 'Abrir lista' },
    nova: { label: 'Não começada', action: 'Começar lista' },
    andamento: {
      label: 'Em andamento',
      action: 'Continuar lista',
      className: styles.stateAndamento,
    },
    concluida: { label: 'Concluída', action: 'Rever lista', className: styles.stateConcluida },
  }

function ListRow({ unit }: { unit: Unit }) {
  const state = unitState(unit)
  const { total, sent, mean } = unitProgress(unit)
  const copy = STATE[state]
  const facts = [
    `${String(total)} ${total === 1 ? 'questão' : 'questões'}`,
    total > 0 ? `${String(sent)} de ${String(total)} respondidas` : null,
    mean !== null ? `média ${formatGrade(mean)}` : null,
  ].filter(Boolean)
  return (
    <li className={styles.listRow}>
      <span className={styles.listIcon} aria-hidden="true">
        <Icon icon={ListChecks} size="md" />
      </span>
      <div className={styles.listBody}>
        <p className={styles.listTitle}>{unit.title}</p>
        <p className={styles.muted}>{facts.join(' · ')}</p>
      </div>
      <span className={cx(styles.state, copy.className)}>{copy.label}</span>
      <LinkButton
        to={`/listas/${unit.id}`}
        variant={state === 'andamento' || state === 'nova' ? 'primary' : 'secondary'}
        aria-label={`${copy.action}: ${unit.title}`}
      >
        {copy.action}
      </LinkButton>
    </li>
  )
}

/** One week of the class, as the teacher titled and ordered it: its lists, then its materials. */
export function WeekSection({ section }: { section: Section }) {
  const units = section.items.flatMap((item) => (item.kind === 'lista' ? [item.unit] : []))
  const materials = section.items.flatMap((item): Material[] =>
    item.kind === 'material' ? [item.material] : [],
  )
  const titleId = `semana-${section.id}`
  return (
    <section className={styles.week} aria-labelledby={titleId}>
      <div>
        <h3 id={titleId} className={styles.weekTitle}>
          {section.title}
        </h3>
        {section.description && <p className={styles.muted}>{section.description}</p>}
      </div>
      {units.length > 0 ? (
        <ul className={styles.lists}>
          {units.map((unit) => (
            <ListRow key={unit.id} unit={unit} />
          ))}
        </ul>
      ) : (
        <p className={styles.muted}>Aguardando a primeira lista desta semana.</p>
      )}
      {materials.length > 0 && (
        <Disclosure
          summary={`Materiais da semana (${String(materials.length)})`}
          icon={Paperclip}
          framed
          defaultOpen={units.length === 0}
        >
          <MaterialList materials={materials} />
        </Disclosure>
      )}
    </section>
  )
}
