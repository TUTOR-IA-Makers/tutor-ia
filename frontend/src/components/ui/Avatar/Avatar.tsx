import { cx } from '@/lib/cx'
import styles from './Avatar.module.css'

export interface AvatarProps {
  initials: string
  tone?: 'default' | 'inverse'
}

export function Avatar({ initials, tone = 'default' }: AvatarProps) {
  return (
    <span className={cx(styles.avatar, tone === 'inverse' && styles.inverse)} aria-hidden="true">
      {initials}
    </span>
  )
}
