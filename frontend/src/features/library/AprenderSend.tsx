import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { Button, Callout, Field, TextInput } from '@/components/ui'
import { useExportMoodleXml } from '@/features/questions'
import { AprenderExtensionError, parseCourseId, sendToAprender } from './aprenderExtension'
import styles from './ExportDialog.module.css'

export interface AprenderSendProps {
  questionIds: readonly string[]
}

type Phase = 'idle' | 'sending' | 'sent'

/**
 * Shown only when the Aprender 3 extension is installed. It sends the same XML
 * as the download; the extension opens the course's import page with it
 * attached, and submits the import there.
 */
export function AprenderSend({ questionIds }: AprenderSendProps) {
  const exportXml = useExportMoodleXml()
  const [course, setCourse] = useState('')
  const [courseError, setCourseError] = useState<string>()
  const [phase, setPhase] = useState<Phase>('idle')
  const [problem, setProblem] = useState<string>()

  const send = () => {
    const courseId = parseCourseId(course)
    if (courseId === null) {
      setCourseError('Cole o link do curso no Aprender 3 ou só o número dele.')
      return
    }
    setCourseError(undefined)
    setProblem(undefined)
    setPhase('sending')
    exportXml.mutate(questionIds, {
      // A refused export is already reported by the export mutation's toast.
      onError: () => {
        setPhase('idle')
      },
      onSuccess: (file) => {
        sendToAprender({ courseId, file }).then(
          () => {
            setPhase('sent')
          },
          (error: unknown) => {
            setPhase('idle')
            setProblem(
              error instanceof AprenderExtensionError
                ? error.message
                : 'Não foi possível falar com a extensão.',
            )
          },
        )
      },
    })
  }

  return (
    <section className={styles.aprender} aria-labelledby="aprender-send-title">
      <h3 id="aprender-send-title" className={styles.aprenderTitle}>
        Enviar para o Aprender 3
      </h3>
      <Field
        label="Curso no Aprender 3"
        hint="Cole o link da página do curso (…/course/view.php?id=…) ou só o número."
        error={courseError}
      >
        {(control) => (
          <TextInput
            {...control}
            value={course}
            inputMode="url"
            autoComplete="off"
            onChange={(event) => {
              setCourse(event.target.value)
            }}
          />
        )}
      </Field>
      <div>
        <Button
          variant="primary"
          icon={ExternalLink}
          isLoading={phase === 'sending'}
          disabled={questionIds.length === 0}
          onClick={send}
        >
          Enviar para o Aprender 3
        </Button>
      </div>
      <p className={styles.state} role="status">
        {phase === 'sent'
          ? 'Abrimos a importação do curso em outra aba. As questões são importadas sozinhas; confira o resultado nessa aba.'
          : ''}
      </p>
      {problem && (
        <Callout tone="danger" title="O envio não foi feito">
          {problem} Você ainda pode baixar o XML e importar à mão.
        </Callout>
      )}
    </section>
  )
}
