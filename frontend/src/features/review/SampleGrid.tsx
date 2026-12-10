import { useState, type CSSProperties } from 'react'
import type { TestCase } from '@/domain'
import styles from './SampleGrid.module.css'

export interface SampleGridProps {
  /** The first test cases: outputs a student can trust, because they came from running the solution. */
  examples: readonly TestCase[]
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
            <pre className={styles.value} aria-label={`${title} do exemplo ${String(index + 1)}`}>
              {sample}
            </pre>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function SampleGrid({ examples }: SampleGridProps) {
  const [highlighted, setHighlighted] = useState<number | null>(null)
  // Both blocks share the grid's rows (subgrid), so example N has the same
  // height in Entrada and Saída: a one-line input sits beside a three-line
  // output as three lines tall, and the numbers line up across.
  const rows = { '--examples': examples.length } as CSSProperties
  return (
    <div
      className={styles.grid}
      style={rows}
      role="presentation"
      onPointerOver={(event) => {
        const row = (event.target as Element).closest('[data-row]')
        setHighlighted(row ? Number(row.getAttribute('data-row')) : null)
      }}
      onPointerLeave={() => {
        setHighlighted(null)
      }}
    >
      <Rows
        title="Entrada"
        samples={examples.map(({ input }) => input)}
        highlighted={highlighted}
      />
      <Rows
        title="Saída"
        samples={examples.map(({ expectedOutput }) => expectedOutput)}
        highlighted={highlighted}
      />
    </div>
  )
}
