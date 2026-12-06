import { FilePlus2, Plus, SearchX } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Button, EmptyState, LinkButton, LoadingState, PageHeader } from '@/components/ui'
import { can, hasActiveFilters } from '@/domain'
import { printPath } from '@/features/print'
import { useQuestionList } from '@/features/questions'
import { RequestErrorState } from '@/features/session'
import { DeleteDialog } from './DeleteDialog'
import { ExportDialog } from './ExportDialog'
import { LibraryFilterBar } from './LibraryFilterBar'
import { QuestionGrid } from './QuestionGrid'
import { SelectionBar } from './SelectionBar'
import { useLibraryFilters } from './useLibraryFilters'
import { useSelection } from './useSelection'
import styles from './LibraryView.module.css'

export function LibraryView() {
  const { filters, update, clear } = useLibraryFilters()
  const list = useQuestionList(filters)
  const questions = useMemo(() => list.data ?? [], [list.data])
  const selectableIds = useMemo(
    () => questions.filter(({ status }) => can(status, 'delete')).map(({ id }) => id),
    [questions],
  )
  const selection = useSelection(selectableIds)
  const [exporting, setExporting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const selectedQuestions = questions.filter((question) => selection.selected.includes(question.id))
  // Only approved questions become XML; the rest of a selection is there to delete.
  const exportable = selectedQuestions.filter(({ status }) => status === 'APROVADA')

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
      <LibraryFilterBar filters={filters} onChange={update} />
      {selection.selected.length > 0 ? (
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
          onClear={selection.clear}
        />
      ) : (
        selectableIds.length > 1 && (
          <div className={styles.bulk}>
            <Button variant="ghost" onClick={selection.selectAll}>
              Selecionar todas ({selectableIds.length})
            </Button>
          </div>
        )
      )}
      <LibraryContent
        state={list}
        isEmpty={questions.length === 0}
        filtered={hasActiveFilters(filters)}
        onClearFilters={clear}
      >
        <QuestionGrid
          questions={questions}
          isSelected={selection.isSelected}
          onToggle={selection.toggle}
        />
      </LibraryContent>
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
