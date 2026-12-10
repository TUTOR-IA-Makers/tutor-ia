import { Download } from 'lucide-react'
import { Button } from '@/components/ui'
import styles from './SelectionBar.module.css'

export interface SelectionBarProps {
  count: number
  approvedCount: number
  onSelectAll: () => void
  onExport: () => void
  onCancel: () => void
}

export function SelectionBar({
  count,
  approvedCount,
  onSelectAll,
  onExport,
  onCancel,
}: SelectionBarProps) {
  return (
    <div className={styles.bar} role="region" aria-label="Questões selecionadas">
      <p className={styles.text} role="status">
        <strong>{count === 1 ? '1 selecionada' : `${String(count)} selecionadas`}</strong>
      </p>
      <div className={styles.actions}>
        <Button variant="ghost" disabled={count >= approvedCount} onClick={onSelectAll}>
          Selecionar todas as aprovadas
        </Button>
        <Button variant="accent" icon={Download} disabled={count === 0} onClick={onExport}>
          Exportar XML
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
