import { useState, type CSSProperties } from 'react'
import type { TestCase } from '@/domain'
import { cx } from '@/lib/cx'
import typography from '@/styles/typography.module.css'
import styles from './SampleGrid.module.css'

export interface SampleGridProps {
  examples: readonly TestCase[]
}

interface SampleColumnProps {
  title: string
  samples: readonly string[]
  highlighted: number | null
}

function SampleColumn({ title, samples, highlighted }: SampleColumnProps) {
  const headingId = `sample-${title}`
  return (
    <div className={styles.block}>
      <h2 id={headingId} className={cx(typography.sectionTitle, styles.title)}>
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
  // Subgrid: example N gets the same height in both columns.
  const gridStyle = { '--examples': examples.length } as CSSProperties
  return (
    <div
      className={styles.grid}
      style={gridStyle}
      role="presentation"
      onPointerOver={(event) => {
        const row = (event.target as Element).closest('[data-row]')
        setHighlighted(row ? Number(row.getAttribute('data-row')) : null)
      }}
      onPointerLeave={() => {
        setHighlighted(null)
      }}
    >
      <SampleColumn
        title="Entrada"
        samples={examples.map(({ input }) => input)}
        highlighted={highlighted}
      />
      <SampleColumn
        title="Saída"
        samples={examples.map(({ expectedOutput }) => expectedOutput)}
        highlighted={highlighted}
      />
    </div>
  )
}
