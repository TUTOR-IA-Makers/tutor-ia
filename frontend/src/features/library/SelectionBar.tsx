import { Download, FileText, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui'
import { selectedLabel } from './selectionLabel'
import styles from './SelectionBar.module.css'

export interface SelectionBarProps {
  count: number
  approvedCount: number
  allSelected: boolean
  onSelectAll: () => void
  onExport: () => void
  onExportPdf: () => void
  onDelete: () => void
  onCancel: () => void
}

export function SelectionBar({
  count,
  approvedCount,
  allSelected,
  onSelectAll,
  onExport,
  onExportPdf,
  onDelete,
  onCancel,
}: SelectionBarProps) {
  return (
    <div className={styles.bar} role="region" aria-label="Questões selecionadas">
      <p className={styles.text} role="status">
        <strong>{selectedLabel(count)}</strong>
        {count > 0 && (
          <span>
            {approvedCount === 0
              ? 'nenhuma aprovada para exportar'
              : approvedCount === count
                ? 'todas aprovadas'
                : `${String(approvedCount)} aprovada${approvedCount === 1 ? '' : 's'} para exportar`}
          </span>
        )}
      </p>
      <div className={styles.actions}>
        <Button variant="ghost" disabled={allSelected} onClick={onSelectAll}>
          Selecionar todas
        </Button>
        <Button variant="danger" icon={Trash2} disabled={count === 0} onClick={onDelete}>
          Excluir
        </Button>
        <Button icon={FileText} disabled={approvedCount === 0} onClick={onExportPdf}>
          Exportar PDF
        </Button>
        <Button variant="accent" icon={Download} disabled={approvedCount === 0} onClick={onExport}>
          Exportar XML
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
