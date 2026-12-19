import { FileCode2, RotateCcw } from 'lucide-react'
import {
  useMemo,
  useRef,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
  type UIEvent,
} from 'react'
import { Icon } from '@/components/ui'
import { cx } from '@/lib/cx'
import { tokenizeC } from '@/lib/syntax'
import styles from './CodeEditor.module.css'

const INDENT = '    '

export interface CodeEditorProps extends Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'onChange'
> {
  value: string
  onChange: (value: string) => void
  filename?: string
  /** Shown as a button in the title bar when given. */
  onReset?: () => void
  /** Ctrl/⌘ + Enter. */
  onSubmitShortcut?: () => void
}

/**
 * A textarea over a highlighted copy of its own text: the student types in a
 * real form control (screen readers, autofill off, undo for typing) and sees
 * the colours of the code viewer underneath.
 *
 * Tab indents, because that is what anyone writing C expects. So the editor is
 * not a keyboard trap, Esc releases it: the next Tab leaves the field, and the
 * hint under the editor says so.
 */
export function CodeEditor({
  value,
  onChange,
  filename = 'envio.c',
  onReset,
  onSubmitShortcut,
  className,
  ...textarea
}: CodeEditorProps) {
  const highlight = useRef<HTMLPreElement>(null)
  const gutter = useRef<HTMLDivElement>(null)
  const released = useRef(false)
  const lines = useMemo(() => tokenizeC(value), [value])

  const syncScroll = (event: UIEvent<HTMLTextAreaElement>) => {
    const { scrollTop, scrollLeft } = event.currentTarget
    if (highlight.current) {
      highlight.current.scrollTop = scrollTop
      highlight.current.scrollLeft = scrollLeft
    }
    if (gutter.current) gutter.current.scrollTop = scrollTop
  }

  const insert = (field: HTMLTextAreaElement, text: string) => {
    field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end')
    onChange(field.value)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const field = event.currentTarget
    if (event.key === 'Escape') {
      released.current = true
      return
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      onSubmitShortcut?.()
      return
    }
    if (event.key === 'Tab' && !event.shiftKey && !released.current) {
      event.preventDefault()
      insert(field, INDENT)
      return
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.altKey) {
      // Keep the indentation of the line the caret is on, and go one deeper after `{`.
      const before = field.value.slice(0, field.selectionStart)
      const line = before.slice(before.lastIndexOf('\n') + 1)
      const indent = /^[ \t]*/.exec(line)?.[0] ?? ''
      event.preventDefault()
      insert(field, `\n${indent}${line.trimEnd().endsWith('{') ? INDENT : ''}`)
      return
    }
    released.current = false
  }

  return (
    <div className={cx(styles.window, className)}>
      <div className={styles.titlebar}>
        <span className={styles.tab}>
          <Icon icon={FileCode2} />
          {filename}
        </span>
        <span className={styles.meta}>
          C · {lines.length} {lines.length === 1 ? 'linha' : 'linhas'}
        </span>
        {onReset && (
          <button type="button" className={styles.action} onClick={onReset}>
            <Icon icon={RotateCcw} />
            Recomeçar
          </button>
        )}
      </div>
      <div className={styles.surface}>
        <div ref={gutter} className={styles.gutter} aria-hidden="true">
          {lines.map((_, index) => (
            <span key={index}>{index + 1}</span>
          ))}
        </div>
        <div className={styles.area}>
          <pre ref={highlight} className={styles.highlight} aria-hidden="true">
            {lines.map((tokens, index) => (
              <span key={index} className={styles.line}>
                {tokens.map((token, position) => (
                  <span key={position} className={styles[token.kind]}>
                    {token.text}
                  </span>
                ))}
                {'\n'}
              </span>
            ))}
          </pre>
          <textarea
            {...textarea}
            className={styles.input}
            value={value}
            wrap="off"
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            onChange={(event) => {
              onChange(event.target.value)
            }}
            onKeyDown={onKeyDown}
            onScroll={syncScroll}
          />
        </div>
      </div>
    </div>
  )
}
