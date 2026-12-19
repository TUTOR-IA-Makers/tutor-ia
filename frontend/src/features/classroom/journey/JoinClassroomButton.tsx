import { KeyRound, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button, Dialog } from '@/components/ui'
import { cx } from '@/lib/cx'
import { JoinClassroomForm } from '../JoinClassroomForm'
import styles from './Journey.module.css'

/**
 * "Entrar com código": the existing enrolment form, in a dialog. Closing it
 * gives the focus back to the button that opened it.
 */
export function JoinClassroomButton({
  variant = 'button',
  className,
}: {
  variant?: 'button' | 'link'
  className?: string | undefined
}) {
  const [open, setOpen] = useState(false)
  // Whichever control opened the dialog gets the focus back when it closes.
  const opener = useRef<HTMLElement | null>(null)
  const close = () => {
    setOpen(false)
    opener.current?.focus()
  }
  const openDialog = (event: { currentTarget: HTMLElement }) => {
    opener.current = event.currentTarget
    setOpen(true)
  }

  return (
    <>
      {variant === 'link' ? (
        <button
          type="button"
          className={cx(styles.linkAction, className)}
          aria-haspopup="dialog"
          onClick={openDialog}
        >
          <Plus aria-hidden="true" size={16} /> Entrar com código
        </button>
      ) : (
        <Button
          size="lg"
          icon={KeyRound}
          className={className}
          aria-haspopup="dialog"
          onClick={openDialog}
        >
          Entrar com código
        </Button>
      )}
      <Dialog
        open={open}
        onClose={close}
        icon={KeyRound}
        title="Entrar em uma turma"
        description="Digite o código de 6 caracteres que o professor compartilhou."
      >
        <JoinClassroomForm />
      </Dialog>
    </>
  )
}
