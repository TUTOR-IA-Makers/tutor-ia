import { useState } from 'react'
import styles from './SampleGrid.module.css'

export interface SampleGridProps {
  input: string
  output: string
}

/** Test cases arrive joined by a blank line (see `withTestCaseExamples`). */
function splitSamples(text: string): string[] {
  return text.trim() === '' ? [] : text.split(/\n{2,}/)
}

interface RowsProps {
  title: string
  samples: readonly string[]
  highlighted: number | null
}

function Rows({ title, samples, highlighted }: RowsProps) {
  const headingId = `sample-${title}`
  return (
    <div className={styles.block}>
      <h2 id={headingId} className={styles.title}>
        {title}
      </h2>
      <ol className={styles.rows} aria-labelledby={headingId}>
        {samples.map((sample, index) => (
          <li
            key={`${String(index)}-${sample}`}
            className={styles.row}
            data-row={index}
            data-highlighted={highlighted === index ? 'true' : undefined}
          >
            <span className={styles.number} aria-hidden="true">
              {index + 1}
            </span>
            <pre className={styles.value}>{sample}</pre>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function SampleGrid({ input, output }: SampleGridProps) {
  const [highlighted, setHighlighted] = useState<number | null>(null)
  return (
    <div
      className={styles.grid}
      role="presentation"
      onPointerOver={(event) => {
        const row = (event.target as Element).closest('[data-row]')
        setHighlighted(row ? Number(row.getAttribute('data-row')) : null)
      }}
      onPointerLeave={() => {
        setHighlighted(null)
      }}
    >
      <Rows title="Entrada" samples={splitSamples(input)} highlighted={highlighted} />
      <Rows title="Saída" samples={splitSamples(output)} highlighted={highlighted} />
    </div>
  )
}
