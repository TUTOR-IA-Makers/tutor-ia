import { Ban, CircleCheck, CircleX, Clock, LoaderCircle, type LucideIcon } from 'lucide-react'
import type { QuestionStatus } from '@/domain'

type Tone = 'success' | 'warning' | 'danger'

/** The glyph tells apart the statuses that share a color. */
export const STATUS_PRESENTATION: Record<QuestionStatus, { icon: LucideIcon; tone: Tone }> = {
  APROVADA: { icon: CircleCheck, tone: 'success' },
  GERADA: { icon: Clock, tone: 'warning' },
  GERANDO: { icon: LoaderCircle, tone: 'warning' },
  FALHOU_VERIFICACAO: { icon: CircleX, tone: 'danger' },
  REJEITADA: { icon: Ban, tone: 'danger' },
}

export function statusTone(status: QuestionStatus): Tone {
  return STATUS_PRESENTATION[status].tone
}
