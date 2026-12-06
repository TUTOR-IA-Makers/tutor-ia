import { Trash2 } from 'lucide-react'
import { Button, Dialog } from '@/components/ui'
import type { QuestionSummary } from '@/domain'
import { useDeleteQuestions } from '@/features/questions'
import styles from './ExportDialog.module.css'

export interface DeleteDialogProps {
  open: boolean
  questions: readonly QuestionSummary[]
  onClose: () => void
  onDeleted: () => void
}

export function DeleteDialog({ open, questions, onClose, onDeleted }: DeleteDialogProps) {
  const remove = useDeleteQuestions()
  const count = questions.length
  const close = () => {
    remove.reset()
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      icon={Trash2}
      title={count === 1 ? 'Excluir 1 questão?' : `Excluir ${String(count)} questões?`}
      description="Elas saem da biblioteca e não podem ser recuperadas."
      footer={
        <>
          <Button onClick={close}>Cancelar</Button>
          <Button
            variant="danger"
            icon={Trash2}
            isLoading={remove.isPending}
            onClick={() => {
              remove.mutate(
                questions.map(({ id }) => id),
                {
                  onSuccess: onDeleted,
                  onSettled: onClose,
                },
              )
            }}
          >
            Excluir {count === 1 ? 'questão' : 'questões'}
          </Button>
        </>
      }
    >
      <ul className={styles.list}>
        {questions.map((question) => (
          <li key={question.id}>{question.title}</li>
        ))}
      </ul>
    </Dialog>
  )
}
