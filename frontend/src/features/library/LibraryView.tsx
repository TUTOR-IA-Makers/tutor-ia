import { FilePlus2, Plus, SearchX } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Button, EmptyState, LinkButton, LoadingState, PageHeader } from '@/components/ui'
import { EMPTY_FILTERS, can, facetCounts, hasActiveFilters, sortQuestions } from '@/domain'
import { printPath } from '@/features/print'
import { useQuestionList } from '@/features/questions'
import { RequestErrorState } from '@/features/session'
import { DeleteDialog } from './DeleteDialog'
import { ExportDialog } from './ExportDialog'
import { FilterSidebar } from './FilterSidebar'
import { LibraryToolbar } from './LibraryToolbar'
import { QuestionGrid } from './QuestionGrid'
import { QuestionTable } from './QuestionTable'
import { SelectionBar } from './SelectionBar'
import { useLibraryFilters } from './useLibraryFilters'
import { useSelection } from './useSelection'
import styles from './LibraryView.module.css'

export function LibraryView() {
  const { filters, update, clear, sort, toggleSort, view, setView } = useLibraryFilters()
  const list = useQuestionList(filters)
  // Without filters this is the same request as `list`, so it costs nothing extra.
  const everything = useQuestionList(EMPTY_FILTERS)
  const questions = useMemo(() => sortQuestions(list.data ?? [], sort), [list.data, sort])
  const counts = useMemo(
    () => facetCounts(everything.data ?? list.data ?? [], filters),
    [everything.data, list.data, filters],
  )
  const selectableIds = useMemo(
    () => questions.filter(({ status }) => can(status, 'delete')).map(({ id }) => id),
    [questions],
  )
  const selection = useSelection(selectableIds)
  const [selecting, setSelecting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const selectedQuestions = useMemo(
    () => questions.filter(({ id }) => selection.isSelected(id)),
    [questions, selection],
  )
  const exportable = selectedQuestions.filter(({ status }) => can(status, 'export'))
  const items = {
    questions,
    selecting,
    isSelected: selection.isSelected,
    onToggle: selection.toggle,
  }
  const filtered = hasActiveFilters(filters)

  const changeSelecting = (next: boolean) => {
    setSelecting(next)
    if (!next) selection.clear()
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="Biblioteca de questões"
        actions={
          <LinkButton to="/gerar" variant="primary" size="lg" icon={Plus}>
            Gerar questão
          </LinkButton>
        }
      />
      <div className={styles.layout}>
        <aside className={styles.side} aria-label="Filtros">
          <FilterSidebar filters={filters} counts={counts} onChange={update} />
        </aside>
        <section className={styles.results} aria-label="Resultados">
          <LibraryToolbar
            sort={sort}
            onSort={toggleSort}
            view={view}
            onView={setView}
            selecting={selecting}
            onSelecting={changeSelecting}
            shown={questions.length}
            total={everything.data?.length ?? questions.length}
            ready={!list.isPending}
            filtered={filtered}
            onClearFilters={clear}
          />
          {selecting && (
            <SelectionBar
              count={selection.selected.length}
              approvedCount={exportable.length}
              allSelected={selection.allSelected}
              onSelectAll={selection.selectAll}
              onExport={() => {
                setExporting(true)
              }}
              onExportPdf={() => {
                // A new tab, so the library keeps its selection and filters.
                window.open(printPath(exportable.map(({ id }) => id)), '_blank', 'noopener')
              }}
              onDelete={() => {
                setDeleting(true)
              }}
              onCancel={() => {
                changeSelecting(false)
              }}
            />
          )}
          <LibraryContent
            state={list}
            isEmpty={questions.length === 0}
            filtered={filtered}
            onClearFilters={clear}
          >
            {view === 'list' ? (
              <QuestionTable {...items} sort={sort} onSort={toggleSort} />
            ) : (
              <QuestionGrid {...items} />
            )}
          </LibraryContent>
        </section>
      </div>
      <DeleteDialog
        open={deleting}
        questions={selectedQuestions}
        onClose={() => {
          setDeleting(false)
        }}
        onDeleted={selection.clear}
      />
      <ExportDialog
        open={exporting}
        questions={exportable}
        onClose={() => {
          setExporting(false)
        }}
      />
    </div>
  )
}

interface LibraryContentProps {
  state: ReturnType<typeof useQuestionList>
  isEmpty: boolean
  filtered: boolean
  onClearFilters: () => void
  children: ReactNode
}

function LibraryContent({
  state,
  isEmpty,
  filtered,
  onClearFilters,
  children,
}: LibraryContentProps) {
  if (state.isPending) return <LoadingState label="Carregando questões" />
  if (state.isError) {
    return <RequestErrorState error={state.error} onRetry={() => void state.refetch()} />
  }
  if (isEmpty && filtered) {
    return (
      <EmptyState
        icon={SearchX}
        title="Nenhuma questão com esses filtros"
        action={<Button onClick={onClearFilters}>Limpar filtros</Button>}
      />
    )
  }
  if (isEmpty) {
    return (
      <EmptyState
        icon={FilePlus2}
        title="Sua biblioteca está vazia"
        action={
          <LinkButton to="/gerar" variant="primary" icon={Plus}>
            Gerar primeira questão
          </LinkButton>
        }
      />
    )
  }
  return <>{children}</>
}
