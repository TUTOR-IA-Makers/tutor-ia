import { useState, type SyntheticEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button, Field, Textarea, TextInput } from '@/components/ui'
import styles from './Classroom.module.css'
import { useCreateUnit } from './mutations'

export function CreateUnitForm({ sectionId }: { sectionId: string }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | undefined>()
  const create = useCreateUnit(sectionId)
  const navigate = useNavigate()

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    if (title.trim().length < 2) {
      setError('Dê um nome à lista, como "Lista 1 — Vetores".')
      return
    }
    setError(undefined)
    create.mutate(
      { title: title.trim(), description: description.trim() },
      { onSuccess: (unit) => void navigate(`/listas/${unit.id}`) },
    )
  }

  return (
    <form className={styles.tileForm} noValidate onSubmit={submit}>
      <Field label="Nome da lista" required error={error}>
        {(field) => (
          <TextInput
            {...field}
            value={title}
            maxLength={120}
            placeholder="Ex.: Lista 1 — Vetores"
            onChange={(event) => {
              setTitle(event.target.value)
            }}
          />
        )}
      </Field>
      <Field label="Orientações" optional>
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
        Criar lista
      </Button>
    </form>
  )
}
