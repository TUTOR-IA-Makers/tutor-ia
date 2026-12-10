import { Ban, CircleCheck, CircleX, Clock, LoaderCircle, type LucideIcon } from 'lucide-react'
import { Icon, type IconSize } from '@/components/ui'
import { STATUS, type QuestionStatus } from '@/domain'
import { cx } from '@/lib/cx'
import styles from './QuestionStatusIcon.module.css'

type Tone = 'success' | 'warning' | 'danger'

/** The glyph tells apart the statuses that share a color. */
const PRESENTATION: Record<QuestionStatus, { icon: LucideIcon; tone: Tone }> = {
  APROVADA: { icon: CircleCheck, tone: 'success' },
  GERADA: { icon: Clock, tone: 'warning' },
  GERANDO: { icon: LoaderCircle, tone: 'warning' },
  FALHOU_VERIFICACAO: { icon: CircleX, tone: 'danger' },
  REJEITADA: { icon: Ban, tone: 'danger' },
}

export interface QuestionStatusIconProps {
  status: QuestionStatus
  size?: IconSize
}

export function QuestionStatusIcon({ status, size = 'md' }: QuestionStatusIconProps) {
  const { icon, tone } = PRESENTATION[status]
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
