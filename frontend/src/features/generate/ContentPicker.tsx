import { useId } from 'react'
import { CONTENTS } from '@/domain'
import { ContentIcon } from '@/features/questions'
import styles from './ContentPicker.module.css'

const TYPICAL: Readonly<Record<string, string>> = {
  'entrada-saida': 'scanf, printf',
  condicionais: 'if, else, switch',
  repeticao: 'for, while',
  vetores: 'int v[n]',
  matrizes: 'int m[l][c]',
  strings: 'char s[], strlen',
  funcoes: 'parâmetros, retorno',
  ponteiros: '*p, &x',
  structs: 'struct, campos',
  recursao: 'caso base',
}

export interface ContentPickerProps {
  value: string
  onChange: (contentId: string) => void
  error?: string | undefined
}

export function ContentPicker({ value, onChange, error }: ContentPickerProps) {
  const name = useId()
  const errorId = `${name}-error`
  return (
    <>
      <div
        className={styles.tiles}
        role="radiogroup"
        aria-label="Conteúdo de programação"
        aria-required="true"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      >
        {CONTENTS.map(({ id, shortLabel }) => (
          <label key={id} className={styles.tile}>
            <input
              type="radio"
              name={name}
              value={id}
              className={styles.radio}
              checked={value === id}
              onChange={() => {
                onChange(id)
              }}
            />
            <span className={styles.icon}>
              <ContentIcon contentId={id} />
            </span>
            <span className={styles.name}>{shortLabel}</span>
            <code className={styles.typical}>{TYPICAL[id]}</code>
          </label>
        ))}
      </div>
      {error && (
        <p id={errorId} className={styles.error} role="alert">
          {error}
        </p>
      )}
    </>
  )
}
