import { useState, type SyntheticEvent } from 'react'
import { Button, Field, Textarea, TextInput } from '@/components/ui'
import styles from './Classroom.module.css'
import { useCreateSection } from './mutations'

/** A new section at the end of the class: a week, a topic, a unit of the syllabus. */
export function CreateSectionForm({ classroomId }: { classroomId: string }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | undefined>()
  const create = useCreateSection(classroomId)

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    if (title.trim().length < 2) {
      setError('Dê um nome à seção, como "Semana 1 — Vetores".')
      return
    }
    setError(undefined)
    create.mutate(
      { title: title.trim(), description: description.trim() },
      {
        onSuccess: () => {
          setTitle('')
          setDescription('')
        },
      },
    )
  }

  return (
    <form className={styles.tileForm} noValidate onSubmit={submit}>
      <Field label="Nome da seção" required error={error}>
        {(field) => (
          <TextInput
            {...field}
            value={title}
            maxLength={120}
            placeholder="Ex.: Semana 1 — Vetores"
            onChange={(event) => {
              setTitle(event.target.value)
            }}
          />
        )}
      </Field>
      <Field label="Descrição" optional>
        {(field) => (
          <Textarea
            {...field}
            value={description}
            maxLength={2000}
            rows={2}
            onChange={(event) => {
              setDescription(event.target.value)
            }}
          />
        )}
      </Field>
      <Button type="submit" variant="primary" block isLoading={create.isPending}>
        Criar seção
      </Button>
    </form>
  )
}
