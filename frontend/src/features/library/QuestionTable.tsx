import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import { Link } from 'react-router'
import { Checkbox, Icon } from '@/components/ui'
import { can, contentLabel, type LibrarySort, type QuestionSummary, type SortKey } from '@/domain'
import { DifficultyMeter, questionPath, QuestionStatusIcon } from '@/features/questions'
import { cx } from '@/lib/cx'
import { formatDate } from '@/lib/formatDate'
import styles from './QuestionTable.module.css'

export interface QuestionTableProps {
  questions: readonly QuestionSummary[]
  sort: LibrarySort
  onSort: (key: SortKey) => void
  selecting: boolean
  isSelected: (id: string) => boolean
  onToggle: (id: string, selected: boolean) => void
}

interface SortHeaderProps {
  sortKey: SortKey
  sort: LibrarySort
  onSort: (key: SortKey) => void
  children: string
}

function SortHeader({ sortKey, sort, onSort, children }: SortHeaderProps) {
  const active = sort.key === sortKey
  const arrow = !active ? ChevronsUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <button
        type="button"
        className={styles.sort}
        onClick={() => {
          onSort(sortKey)
        }}
      >
        {children}
        <Icon icon={arrow} className={cx(styles.arrow, active && styles.active)} />
      </button>
    </th>
  )
}

export function QuestionTable({
  questions,
  sort,
  onSort,
  selecting,
  isSelected,
  onToggle,
}: QuestionTableProps) {
  return (
    <div className={styles.wrap}>
      <table className={styles.table} aria-label="Questões">
        <thead>
          <tr>
            <th scope="col">#</th>
            {selecting && (
              <th scope="col" className={styles.narrow}>
                <span className="visually-hidden">Seleção</span>
              </th>
            )}
            <SortHeader sortKey="status" sort={sort} onSort={onSort}>
              Status
            </SortHeader>
            <th scope="col">Questão</th>
            <SortHeader sortKey="difficulty" sort={sort} onSort={onSort}>
              Dificuldade
            </SortHeader>
            <SortHeader sortKey="date" sort={sort} onSort={onSort}>
              Criada em
            </SortHeader>
          </tr>
        </thead>
        <tbody>
          {questions.map((question) => {
            const selectable = can(question.status, 'delete')
            const checkable = selecting && selectable
            const selected = isSelected(question.id)
            return (
              <tr
                key={question.id}
                className={cx(
                  selected && styles.selected,
                  checkable && styles.checkable,
                  selecting && !selectable && styles.dimmed,
                )}
                // The click on the row only repeats what the checkbox already offers to the keyboard.
                onClick={
                  checkable
                    ? () => {
                        onToggle(question.id, !selected)
                      }
                    : undefined
                }
              >
                <td className={styles.code} title={question.code}>
                  {question.code}
                </td>
                {selecting && (
                  <td className={styles.narrow}>
                    {checkable && (
                      <Checkbox
                        label={`Selecionar ${question.title}`}
                        hideLabel
                        checked={selected}
                        onClick={(event) => {
                          event.stopPropagation()
                        }}
                        onChange={(event) => {
                          onToggle(question.id, event.target.checked)
                        }}
                      />
                    )}
                  </td>
                )}
                <td className={styles.narrow}>
                  <QuestionStatusIcon status={question.status} />
                </td>
                <td>
                  <div className={styles.name}>
                    {selecting ? (
                      <span className={styles.title}>{question.title}</span>
                    ) : (
                      <Link to={questionPath(question.id)} className={styles.link}>
                        {question.title}
                      </Link>
                    )}
                    <span className={styles.content}>{contentLabel(question.contentId)}</span>
                  </div>
                </td>
                <td>
                  <DifficultyMeter rating={question.difficulty.min} />
                </td>
                <td className={styles.date}>
                  <time dateTime={question.createdAt}>{formatDate(question.createdAt)}</time>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
