import { useState, type SyntheticEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button, Field, TextInput } from '@/components/ui'
import styles from './Classroom.module.css'
import { useCreateClassroom } from './mutations'

export function CreateClassroomForm() {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | undefined>()
  const create = useCreateClassroom()
  const navigate = useNavigate()

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (trimmed.length < 2) {
      setError('Dê um nome à turma, como "APC — Turma A".')
      return
    }
    setError(undefined)
    create.mutate(trimmed, {
      onSuccess: (created) => void navigate(`/turmas/${created.id}`),
    })
  }

  return (
    <form className={styles.tileForm} noValidate onSubmit={submit}>
      <Field label="Nome da turma" required error={error}>
        {(field) => (
          <TextInput
            {...field}
            value={name}
            maxLength={100}
            placeholder="Ex.: APC — Turma A"
            onChange={(event) => {
              setName(event.target.value)
            }}
          />
        )}
      </Field>
      <Button type="submit" variant="primary" block isLoading={create.isPending}>
        Criar turma
      </Button>
    </form>
  )
}
