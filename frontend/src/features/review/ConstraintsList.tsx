import { CircleCheck, CircleX, ShieldCheck } from 'lucide-react'
import { Icon } from '@/components/ui'
import {
  STRUCTURE_GROUPS,
  structureLabel,
  type ConstraintCheck,
  type StructureRules,
} from '@/domain'
import { cx } from '@/lib/cx'
import styles from './ConstraintsList.module.css'

export interface ConstraintsListProps {
  structures: StructureRules
  checks: readonly ConstraintCheck[]
  /** Teacher-facing labels by structure id, from the backend's catalog. */
  labels?: Readonly<Record<string, string>>
}

function findCheck(checks: readonly ConstraintCheck[], rule: keyof StructureRules, id: string) {
  return checks.find((check) => check.rule === rule && check.structureId === id)
}

function verdict(rule: keyof StructureRules, check: ConstraintCheck | undefined): string {
  if (check) return check.satisfied ? 'Respeitada' : 'Violada'
  return rule === 'allowed' ? 'Uso livre' : 'Sem verificação'
}

/**
 * What a group shows: the structures the teacher marked, then any the backend
 * also checked under the same rule — the ones forbidden by default. Without the
 * second part a violated default prohibition was invisible here.
 */
function entries(
  structures: StructureRules,
  checks: readonly ConstraintCheck[],
  kind: keyof StructureRules,
) {
  const marked = structures[kind].map((id) => ({ id, implicit: false }))
  const extra = checks
    .filter((check) => check.rule === kind && !structures[kind].includes(check.structureId))
    .map((check) => ({ id: check.structureId, implicit: true }))
  return [...marked, ...extra]
}

export function ConstraintsList({ structures, checks, labels = {} }: ConstraintsListProps) {
  return (
    <section className={styles.section} aria-labelledby="constraints-title">
      <h2 id="constraints-title" className={styles.title}>
        <Icon icon={ShieldCheck} size="md" />
        Restrições e estruturas em C
      </h2>
      <div className={styles.groups}>
        {/* "Allowed" is no longer offered when generating; show it only on older
            questions that still carry it. */}
        {STRUCTURE_GROUPS.map((group) => ({
          group,
          items: entries(structures, checks, group.kind),
        }))
          .filter(({ group, items }) => group.kind !== 'allowed' || items.length > 0)
          .map(({ group, items }) => (
            <div key={group.kind} className={styles.group}>
              <h3 className={styles.groupTitle}>{group.title}</h3>
              {items.length === 0 ? (
                <p className={styles.empty}>Nenhuma.</p>
              ) : (
                <ul className={styles.list}>
                  {items.map(({ id, implicit }) => {
                    const check = findCheck(checks, group.kind, id)
                    const violated = check?.satisfied === false
                    return (
                      <li key={id} className={cx(styles.item, violated && styles.violated)}>
                        <Icon icon={violated ? CircleX : CircleCheck} />
                        <code className={styles.name}>{labels[id] ?? structureLabel(id)}</code>
                        <span className={styles.verdict}>
                          {verdict(group.kind, check)}
                          {implicit && <span className={styles.implicit}> · por padrão</span>}
                        </span>
                        {check?.detail && <span className={styles.detail}>{check.detail}</span>}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          ))}
      </div>
    </section>
  )
}
