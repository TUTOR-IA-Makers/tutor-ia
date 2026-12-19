import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '../Icon'
import styles from './BackLink.module.css'

export interface BackLinkProps {
  to: string
  /** Name of the destination ("Biblioteca"); the verb is only read aloud. */
  children: ReactNode
}

export function BackLink({ to, children }: BackLinkProps) {
  return (
    <Link to={to} className={styles.link}>
      <Icon icon={ChevronLeft} className={styles.icon} />
      <span className="visually-hidden">Voltar para</span> {children}
    </Link>
  )
}
