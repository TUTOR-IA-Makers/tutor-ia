import { Ban, Braces, CircleCheck } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button, Callout, Chip, Icon, type ChipTone } from '@/components/ui'
import type { StructureOption, StructureRules } from '@/domain'
import { cx } from '@/lib/cx'
import { toggleExclusive } from './exclusiveRules'
import { FormSection } from './FormSection'
import styles from './StructuresPanel.module.css'

type DraftKind = 'required' | 'forbidden'

const GROUPS: readonly { kind: DraftKind; title: string; tone: ChipTone; icon: LucideIcon }[] = [
  { kind: 'required', title: 'Obrigatórias', tone: 'accent', icon: CircleCheck },
  { kind: 'forbidden', title: 'Proibidas', tone: 'danger', icon: Ban },
]

export interface StructuresPanelProps {
  options: readonly StructureOption[]
  value: StructureRules
  onChange: (value: StructureRules) => void
  error?: string | undefined
}

export function StructuresPanel({ options, value, onChange, error }: StructuresPanelProps) {
  const known = new Set(options.map(({ id }) => id))
  const hasUnknown = [...value.required, ...value.allowed, ...value.forbidden].some(
    (id) => !known.has(id),
  )
  return (
    <FormSection title="Estruturas em C" icon={Braces}>
      {hasUnknown && (
        <Callout tone="danger" title="Seleções desatualizadas">
          Algumas estruturas selecionadas não existem mais no catálogo.
          <Button
            onClick={() => {
              onChange({
                required: value.required.filter((id) => known.has(id)),
                allowed: value.allowed.filter((id) => known.has(id)),
                forbidden: value.forbidden.filter((id) => known.has(id)),
              })
            }}
          >
            Remover estruturas fora do catálogo
          </Button>
        </Callout>
      )}
      <div className={styles.groups}>
        {GROUPS.map(({ kind, title, tone, icon }) => (
          <fieldset key={kind} className={styles.group}>
            <legend className={cx(styles.legend, styles[kind])}>
              <Icon icon={icon} />
              {title}
            </legend>
            <div className={styles.chips}>
              {options.map(({ id, label }) => (
                <Chip
                  key={id}
                  tone={tone}
                  pressed={value[kind].includes(id)}
                  onToggle={() => {
                    onChange(toggleExclusive(value, kind, id))
                  }}
                >
                  {label}
                </Chip>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      {error && (
        <Callout tone="danger" title="Regra de consistência" role="alert">
          {error}
        </Callout>
      )}
    </FormSection>
  )
}
