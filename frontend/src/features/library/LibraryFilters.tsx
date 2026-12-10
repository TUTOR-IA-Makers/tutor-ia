import { ChevronDown } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { Button, Icon, SearchInput } from '@/components/ui'
import {
  bandRange,
  CONTENTS,
  DIFFICULTY_BANDS,
  hasActiveFilters,
  STATUS,
  type FacetCounts,
  type LibraryFilters as Filters,
  type QuestionStatus,
} from '@/domain'
import { DifficultyMeter, QuestionStatusIcon } from '@/features/questions'
import { useDebouncedValue } from '@/lib/react'
import styles from './LibraryFilters.module.css'

export const SEARCH_DEBOUNCE_MS = 250

const STATUS_OPTIONS: readonly QuestionStatus[] = [
  'APROVADA',
  'GERADA',
  'GERANDO',
  'FALHOU_VERIFICACAO',
  'REJEITADA',
]

export interface LibraryFiltersProps {
  filters: Filters
  counts: FacetCounts
  onChange: (patch: Partial<Filters>) => void
  onClear: () => void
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

export function LibraryFilters({ filters, counts, onChange, onClear }: LibraryFiltersProps) {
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
            <Option
              key={status}
              checked={filters.statuses.includes(status)}
              count={counts.statuses[status] ?? 0}
              onChange={(checked) => {
                onChange({
                  statuses: toggled(filters.statuses, status, checked),
                })
              }}
            >
              <span aria-hidden="true" className={styles.glyph}>
                <QuestionStatusIcon status={status} size="sm" />
              </span>
              {STATUS[status].label}
            </Option>
          ))}
        </Group>
        <Group title="Dificuldade">
          {DIFFICULTY_BANDS.map((band) => (
            <Option
              key={band.id}
              checked={filters.difficulties.includes(band.id)}
              count={counts.difficulties[band.id] ?? 0}
              onChange={(checked) => {
                onChange({
                  difficulties: toggled(filters.difficulties, band.id, checked),
                })
              }}
            >
              <DifficultyMeter rating={bandRange(band.id).max} showRating={false} />
            </Option>
          ))}
        </Group>
        <Group title="Conteúdo">
          {CONTENTS.map((content) => (
            <Option
              key={content.id}
              checked={filters.contentIds.includes(content.id)}
              count={counts.contentIds[content.id] ?? 0}
              onChange={(checked) => {
                onChange({ contentIds: toggled(filters.contentIds, content.id, checked) })
              }}
            >
              {content.shortLabel}
            </Option>
          ))}
        </Group>
        {hasActiveFilters(filters) && (
          <Button variant="ghost" onClick={onClear}>
            Limpar
          </Button>
        )}
      </div>
    </div>
  )
}
