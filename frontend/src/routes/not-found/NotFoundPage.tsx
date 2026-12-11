import { ArrowLeft, MapPinOff } from 'lucide-react'
import { useLocation } from 'react-router'
import { EmptyState, LinkButton, PageHeader } from '@/components/ui'
import { useDocumentTitle } from '@/lib/dom'

export function NotFoundPage() {
  const { pathname } = useLocation()
  useDocumentTitle('Página não encontrada')
  return (
    <>
      <PageHeader title="Página não encontrada" />
      <EmptyState
        icon={MapPinOff}
        title="Este endereço não existe"
        description={
          <>
            Não existe nada em <code>{pathname}</code>. Confira o endereço ou volte para a
            biblioteca.
          </>
        }
        action={
          <LinkButton to="/biblioteca" variant="primary" icon={ArrowLeft}>
            Voltar à biblioteca
          </LinkButton>
        }
      />
    </>
  )
}
