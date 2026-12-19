import { useState, type SyntheticEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button, Field, TextInput } from '@/components/ui'
import { JOIN_CODE_PATTERN, normalizeJoinCode } from '@/domain'
import { describeClassroomError } from './errors'
import styles from './Classroom.module.css'
import { useJoinClassroom } from './mutations'

export function JoinClassroomForm() {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | undefined>()
  const join = useJoinClassroom()
  const navigate = useNavigate()

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    const normalized = normalizeJoinCode(code)
    if (!JOIN_CODE_PATTERN.test(normalized)) {
      setError('Digite o código que o professor mostrou, como K7QM2P.')
      return
    }
    setError(undefined)
    join.mutate(normalized, {
      onSuccess: (classroom) => void navigate(`/turmas/${classroom.id}`),
      onError: (cause) => {
        setError(describeClassroomError(cause).message)
      },
    })
  }

  return (
    <form className={styles.tileForm} noValidate onSubmit={submit}>
      <Field label="Código da turma" required error={error}>
        {(field) => (
          <TextInput
            {...field}
            value={code}
            maxLength={32}
            autoComplete="off"
            placeholder="K7QM2P"
            autoCapitalize="characters"
            spellCheck={false}
            className={styles.code}
            onChange={(event) => {
              setCode(event.target.value)
            }}
          />
        )}
      </Field>
      <Button type="submit" variant="primary" block isLoading={join.isPending}>
        Entrar na turma
      </Button>
    </form>
  )
}
