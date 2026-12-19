import type { LucideIcon } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Icon } from '@/components/ui'
import { cx } from '@/lib/cx'
import typography from '@/styles/typography.module.css'
import styles from './FormSection.module.css'

export interface FormSectionProps {
  title: string
  icon: LucideIcon
  required?: boolean
  optional?: boolean
  children: ReactNode
}

export function FormSection({ title, icon, required, optional, children }: FormSectionProps) {
  const titleId = useId()
  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <h2 id={titleId} className={cx(typography.sectionTitle, styles.title)}>
        <Icon icon={icon} size="md" />
        {title}
        {required && (
          <span className={styles.required} aria-hidden="true">
            *
          </span>
        )}
        {optional && <span className={styles.optional}>(opcional)</span>}
      </h2>
      {children}
    </section>
  )
}
