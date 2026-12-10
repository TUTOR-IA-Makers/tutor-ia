import { ChevronDown } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { Icon, SearchInput } from '@/components/ui'
import {
  bandRange,
  CONTENTS,
  DIFFICULTY_BANDS,
  STATUS,
  type FacetCounts,
  type LibraryFilters,
  type QuestionStatus,
} from '@/domain'
import { DifficultyMeter, QuestionStatusIcon } from '@/features/questions'
import { useDebouncedValue } from '@/lib/react'
import styles from './FilterSidebar.module.css'

export const SEARCH_DEBOUNCE_MS = 250

const STATUS_OPTIONS: readonly QuestionStatus[] = [
  'APROVADA',
  'GERADA',
  'FALHOU_VERIFICACAO',
  'REJEITADA',
]

type FacetKey = 'statuses' | 'difficulties' | 'contentIds'

export interface FilterSidebarProps {
  filters: LibraryFilters
  counts: FacetCounts
  onChange: (patch: Partial<LibraryFilters>) => void
}

function toggled<T>(values: readonly T[], value: T, checked: boolean): T[] {
  const rest = values.filter((item) => item !== value)
  return checked ? [...rest, value] : rest
}

interface OptionProps {
  checked: boolean
  count: number
  onChange: (checked: boolean) => void
  children: ReactNode
}

function Option({ checked, count, onChange, children }: OptionProps) {
  return (
    <label className={styles.option}>
      <input
        type="checkbox"
        className={styles.box}
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked)
        }}
      />
      <span className={styles.name}>{children}</span>
      <span className={styles.count} aria-hidden="true">
        {count}
      </span>
      <span className="visually-hidden">{`, ${String(count)}`}</span>
    </label>
  )
}

interface GroupProps {
  title: string
  children: ReactNode
}

function Group({ title, children }: GroupProps) {
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>{title}</legend>
      {children}
    </fieldset>
  )
}

export function FilterSidebar({ filters, counts, onChange }: FilterSidebarProps) {
  const [search, setSearch] = useState(filters.search)
  const [committed, setCommitted] = useState(filters.search)
  const [open, setOpen] = useState(false)
  const debounced = useDebouncedValue(search, SEARCH_DEBOUNCE_MS)
  const panelId = useId()

  if (filters.search !== committed) {
    setCommitted(filters.search)
    setSearch(filters.search)
  }

  useEffect(() => {
    if (debounced !== search || debounced === committed) return
    onChange({ search: debounced })
  }, [debounced, search, committed, onChange])

  const facet = (key: FacetKey, id: string) => {
    const selected: readonly string[] = filters[key]
    return {
      checked: selected.includes(id),
      count: counts[key][id] ?? 0,
      onChange: (checked: boolean) => {
        onChange({ [key]: toggled(selected, id, checked) })
      },
    }
  }

  return (
    <div className={styles.filters}>
      <div role="search" className={styles.search}>
        <SearchInput
          label="Buscar por título"
          placeholder="Buscar por título"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
        />
      </div>
      <button
        type="button"
        className={styles.disclosure}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((current) => !current)
        }}
      >
        Filtros
        <Icon icon={ChevronDown} className={styles.chevron} />
      </button>
      <div id={panelId} className={styles.panel} data-open={open}>
        <Group title="Status">
          {STATUS_OPTIONS.map((status) => (
            <Option key={status} {...facet('statuses', status)}>
              <span aria-hidden="true" className={styles.glyph}>
                <QuestionStatusIcon status={status} size="sm" />
              </span>
              {STATUS[status].label}
            </Option>
          ))}
        </Group>
        <Group title="Dificuldade">
          {DIFFICULTY_BANDS.map((band) => (
            <Option key={band.id} {...facet('difficulties', band.id)}>
              <DifficultyMeter rating={bandRange(band.id).max} showRating={false} />
            </Option>
          ))}
        </Group>
        <Group title="Conteúdo">
          {CONTENTS.map((content) => (
            <Option key={content.id} {...facet('contentIds', content.id)}>
              {content.shortLabel}
            </Option>
          ))}
        </Group>
      </div>
    </div>
  )
}
