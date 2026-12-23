import { FileUp, Link2, NotebookText } from 'lucide-react'
import { useRef, useState, type SyntheticEvent } from 'react'
import { Button, Field, Icon, Textarea, TextInput } from '@/components/ui'
import {
  formatBytes,
  MATERIAL_FILE_EXTENSIONS,
  MATERIAL_MAX_BYTES,
  materialFileProblem,
  type MaterialKind,
} from '@/domain'
import { HttpError } from '@/lib/http'
import { cx } from '@/lib/cx'
import styles from './Classroom.module.css'
import { describeClassroomError } from './errors'
import { useAddMaterial, useUploadMaterial } from './mutations'

const KINDS: { kind: MaterialKind; label: string; icon: typeof Link2 }[] = [
  { kind: 'arquivo', label: 'Arquivo', icon: FileUp },
  { kind: 'link', label: 'Link', icon: Link2 },
  { kind: 'texto', label: 'Texto', icon: NotebookText },
]

const ACCEPT = MATERIAL_FILE_EXTENSIONS.map((extension) => `.${extension}`).join(',')

function uploadError(cause: unknown): string {
  if (cause instanceof HttpError && cause.status === 413) {
    return `O arquivo passa do limite de ${formatBytes(MATERIAL_MAX_BYTES)}.`
  }
  if (cause instanceof HttpError && cause.status === 422) {
    return 'O servidor recusou o arquivo: o conteúdo não corresponde ao tipo, ou o tipo não é aceito.'
  }
  return describeClassroomError(cause).message
}

export function MaterialForm({ sectionId }: { sectionId: string }) {
  const [kind, setKind] = useState<MaterialKind>('arquivo')
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [body, setBody] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | undefined>()
  const fileInput = useRef<HTMLInputElement>(null)
  const add = useAddMaterial(sectionId)
  const upload = useUploadMaterial(sectionId)

  const reset = () => {
    setTitle('')
    setUrl('')
    setBody('')
    setFile(null)
    setError(undefined)
    if (fileInput.current) fileInput.current.value = ''
  }
  const onError = (cause: unknown) => {
    setError(kind === 'arquivo' ? uploadError(cause) : describeClassroomError(cause).message)
  }

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    if (kind === 'arquivo') {
      if (!file) {
        setError('Escolha um arquivo.')
        return
      }
      const problem = materialFileProblem(file.name, file.size)
      if (problem) {
        setError(problem)
        return
      }
      setError(undefined)
      upload.mutate({ file, title: title.trim() }, { onSuccess: reset, onError })
      return
    }
    if (!title.trim()) {
      setError('Dê um título ao material.')
      return
    }
    if (kind === 'link') {
      if (!/^https?:\/\/\S+$/i.test(url.trim())) {
        setError('O link precisa começar com http:// ou https://.')
        return
      }
      setError(undefined)
      add.mutate(
        { kind, title: title.trim(), url: url.trim(), body: body.trim() },
        { onSuccess: reset, onError },
      )
      return
    }
    if (!body.trim()) {
      setError('Escreva o texto do material.')
      return
    }
    setError(undefined)
    add.mutate({ kind, title: title.trim(), body }, { onSuccess: reset, onError })
  }

  return (
    <form className={styles.tileForm} noValidate onSubmit={submit}>
      <div className={styles.segmented} role="group" aria-label="Tipo de material">
        {KINDS.map((option) => (
          <button
            key={option.kind}
            type="button"
            aria-pressed={kind === option.kind}
            className={cx(styles.segment, kind === option.kind && styles.segmentOn)}
            onClick={() => {
              setKind(option.kind)
              setError(undefined)
            }}
          >
            <Icon icon={option.icon} /> {option.label}
          </button>
        ))}
      </div>

      {kind === 'arquivo' && (
        <Field
          label="Arquivo"
          required
          hint={`Slides, PDF, imagem ou código. Até ${formatBytes(MATERIAL_MAX_BYTES)}.`}
        >
          {(field) => (
            <input
              {...field}
              ref={fileInput}
              type="file"
              accept={ACCEPT}
              className={styles.fileInput}
              onChange={(event) => {
                const chosen = event.target.files?.[0] ?? null
                setFile(chosen)
                setError(chosen ? materialFileProblem(chosen.name, chosen.size) : undefined)
              }}
            />
          )}
        </Field>
      )}

      <Field
        label="Título"
        required={kind !== 'arquivo'}
        optional={kind === 'arquivo'}
        hint={kind === 'arquivo' ? 'Se ficar vazio, usa o nome do arquivo.' : undefined}
      >
        {(field) => (
          <TextInput
            {...field}
            value={title}
            maxLength={200}
            placeholder={kind === 'link' ? 'Ex.: Slides — Aula 3' : undefined}
            onChange={(event) => {
              setTitle(event.target.value)
            }}
          />
        )}
      </Field>

      {kind === 'link' && (
        <Field label="Endereço" required>
          {(field) => (
            <TextInput
              {...field}
              type="url"
              value={url}
              placeholder="https://"
              onChange={(event) => {
                setUrl(event.target.value)
              }}
            />
          )}
        </Field>
      )}

      {kind !== 'arquivo' && (
        <Field
          label={kind === 'link' ? 'Observação' : 'Texto'}
          required={kind === 'texto'}
          optional={kind === 'link'}
        >
          {(field) => (
            <Textarea
              {...field}
              value={body}
              rows={kind === 'texto' ? 6 : 2}
              maxLength={20_000}
              onChange={(event) => {
                setBody(event.target.value)
              }}
            />
          )}
        </Field>
      )}

      {error && (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" block isLoading={add.isPending || upload.isPending}>
        {kind === 'arquivo' ? 'Enviar arquivo' : 'Adicionar material'}
      </Button>
    </form>
  )
}
