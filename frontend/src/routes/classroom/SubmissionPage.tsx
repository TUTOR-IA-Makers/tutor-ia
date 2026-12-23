import { useParams } from 'react-router'
import { BackLink, CodeViewer, LoadingState, PageHeader } from '@/components/ui'
import { classroomStyles as styles, SubmissionResult, useSubmission } from '@/features/classroom'
import { RequestErrorState } from '@/features/session'
import { useDocumentTitle } from '@/lib/dom'

export function SubmissionPage() {
  const { id = '' } = useParams()
  const { data: submission, error, refetch, isPending } = useSubmission(id)
  useDocumentTitle('Correção do envio')

  if (isPending) return <LoadingState label="Carregando o envio" />
  if (error) return <RequestErrorState error={error} onRetry={() => void refetch()} />

  return (
    <div className={styles.page}>
      <PageHeader
        before={<BackLink to={`/atividades/${submission.activityId}`}>Atividade</BackLink>}
        title="Correção do envio"
        subtitle={`${submission.studentName} · ${new Date(submission.submittedAt).toLocaleString('pt-BR')}`}
      />
      <div className={styles.columns}>
        <SubmissionResult submission={submission} />
        <CodeViewer code={submission.source} filename="envio.c" label="Código enviado" />
      </div>
    </div>
  )
}
