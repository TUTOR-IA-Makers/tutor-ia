import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  CircleCheck,
  Gauge,
  LayoutGrid,
  Rows3,
  SquareCheck,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Icon } from '@/components/ui'
import type { LibrarySort, LibraryViewMode, SortKey } from '@/domain'
import { cx } from '@/lib/cx'
import { countLabel } from './countLabel'
import styles from './LibraryToolbar.module.css'

const SORTS: readonly { key: SortKey; label: string; icon: LucideIcon }[] = [
  { key: 'status', label: 'Status', icon: CircleCheck },
  { key: 'difficulty', label: 'Dificuldade', icon: Gauge },
  { key: 'date', label: 'Data', icon: CalendarDays },
]

const VIEWS: readonly { value: LibraryViewMode; label: string; icon: LucideIcon }[] = [
  { value: 'cards', label: 'Cards', icon: LayoutGrid },
  { value: 'list', label: 'Lista', icon: Rows3 },
]

export interface LibraryToolbarProps {
  sort: LibrarySort
  onSort: (key: SortKey) => void
  view: LibraryViewMode
  onView: (view: LibraryViewMode) => void
  selecting: boolean
  onSelecting: (selecting: boolean) => void
  shown: number
  total: number
  ready: boolean
  filtered: boolean
  onClearFilters: () => void
}

export function LibraryToolbar({
  sort,
  onSort,
  view,
  onView,
  selecting,
  onSelecting,
  shown,
  total,
  ready,
  filtered,
  onClearFilters,
}: LibraryToolbarProps) {
  return (
    <div className={styles.toolbar}>
      <button
        type="button"
        className={cx(styles.button, styles.select)}
        aria-pressed={selecting}
        onClick={() => {
          onSelecting(!selecting)
        }}
      >
        <Icon icon={SquareCheck} />
        Selecionar
      </button>
      <div role="group" aria-label="Ordenar por" className={cx(styles.segment, styles.sorts)}>
        {SORTS.map(({ key, label, icon }) => {
          const active = sort.key === key
          return (
            <button
              key={key}
              type="button"
              className={cx(styles.button, styles.sort)}
              aria-pressed={active}
              onClick={() => {
                onSort(key)
              }}
            >
              <Icon icon={icon} />
              {label}
              {active && (
                <>
                  <Icon icon={sort.direction === 'asc' ? ArrowUp : ArrowDown} />
                  <span className="visually-hidden">
                    , {sort.direction === 'asc' ? 'crescente' : 'decrescente'}
                  </span>
                </>
              )}
            </button>
          )
        })}
      </div>
      <div className={styles.summary}>
        <p role="status" className={styles.count}>
          {ready ? countLabel(shown, total) : ''}
        </p>
        {filtered && (
          <button type="button" className={styles.clear} onClick={onClearFilters}>
            <Icon icon={X} />
            Limpar filtros
          </button>
        )}
      </div>
      <div role="group" aria-label="Modo de exibição" className={styles.segment}>
        {VIEWS.map(({ value, label, icon }) => (
          <button
            key={value}
            type="button"
            className={styles.button}
            aria-pressed={view === value}
            onClick={() => {
              onView(value)
            }}
          >
            <Icon icon={icon} />
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
