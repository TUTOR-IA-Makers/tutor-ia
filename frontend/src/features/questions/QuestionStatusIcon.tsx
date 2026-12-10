import { Icon, type IconSize } from '@/components/ui'
import { STATUS, type QuestionStatus } from '@/domain'
import { cx } from '@/lib/cx'
import { STATUS_PRESENTATION } from './statusPresentation'
import styles from './QuestionStatusIcon.module.css'

export interface QuestionStatusIconProps {
  status: QuestionStatus
  size?: IconSize
}

export function QuestionStatusIcon({ status, size = 'md' }: QuestionStatusIconProps) {
  const { icon, tone } = STATUS_PRESENTATION[status]
  const { label } = STATUS[status]
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-tone={tone}
      className={cx(styles.icon, styles[tone])}
    >
      <Icon icon={icon} size={size} />
    </span>
  )
}
