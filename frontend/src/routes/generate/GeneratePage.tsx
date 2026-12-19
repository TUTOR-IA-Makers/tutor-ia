import { PageHeader } from '@/components/ui'
import { GenerateForm } from '@/features/generate'
import { useDocumentTitle } from '@/lib/dom'
import styles from './GeneratePage.module.css'

const CRUMBS = [{ label: 'Biblioteca', to: '/biblioteca' }, { label: 'Gerar questão' }]

export function GeneratePage() {
  useDocumentTitle('Configurar nova questão')
  return (
    <div className={styles.page}>
      <PageHeader crumbs={CRUMBS} title="Configurar nova questão" />
      <GenerateForm />
    </div>
  )
}
