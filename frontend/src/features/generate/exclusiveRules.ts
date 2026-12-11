import { conflicts, toggleRule, type StructureRuleKind, type StructureRules } from '@/domain'

/** Toggles a structure and, when it was just selected, drops whatever it
 * contradicts from the other group, so the conflict never reaches validation. */
export function toggleExclusive(
  rules: StructureRules,
  kind: StructureRuleKind,
  id: string,
): StructureRules {
  const next = toggleRule(rules, kind, id)
  if (!next[kind].includes(id)) return next
  const clashes = conflicts(next)
  const drop = new Set(
    clashes.map(([required, forbidden]) => (kind === 'forbidden' ? required : forbidden)),
  )
  if (drop.size === 0) return next
  const other = kind === 'forbidden' ? 'required' : 'forbidden'
  return { ...next, [other]: next[other].filter((item) => !drop.has(item)) }
}
