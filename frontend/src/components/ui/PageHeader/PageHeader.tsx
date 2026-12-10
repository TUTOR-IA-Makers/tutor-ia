import type { ReactNode } from 'react'
import { Link } from 'react-router'
import styles from './PageHeader.module.css'

export interface Crumb {
  label: string
  to?: string
}

export interface PageHeaderProps {
  crumbs?: readonly Crumb[]
  title: ReactNode
  subtitle?: ReactNode
  eyebrow?: ReactNode
  description?: ReactNode
  before?: ReactNode
  meta?: ReactNode
  actions?: ReactNode
}

export function PageHeader({
  crumbs,
  title,
  subtitle,
  eyebrow,
  description,
  before,
  meta,
  actions,
}: PageHeaderProps) {
  return (
    <header className={styles.header}>
      {before}
      {crumbs && crumbs.length > 0 && (
        <nav aria-label="Trilha" className={styles.crumbs}>
          <ol>
            {crumbs.map((crumb, index) => {
              const last = index === crumbs.length - 1
              return (
                <li key={`${crumb.label}-${String(index)}`}>
                  {crumb.to && !last ? (
                    <Link to={crumb.to}>{crumb.label}</Link>
                  ) : (
                    <span aria-current={last ? 'page' : undefined}>{crumb.label}</span>
                  )}
                </li>
              )
            })}
          </ol>
        </nav>
      )}
      <div className={styles.row}>
        <div className={styles.heading}>
          {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
          <h1 className={styles.title}>
            {title}
            {subtitle && <span className={styles.subtitle}>{subtitle}</span>}
          </h1>
          {description && <p className={styles.description}>{description}</p>}
        </div>
        {(Boolean(meta) || Boolean(actions)) && (
          <div className={styles.aside}>
            {meta}
            {actions}
          </div>
        )}
      </div>
    </header>
  )
}
