import { StatusBadge, type BadgeTone } from '@/components/ui'
import { SUBMISSION_STATE_LABEL, type SubmissionState } from '@/domain'

const TONE: Record<SubmissionState, BadgeTone> = {
  ENFILEIRADA: 'neutral',
  AVALIANDO: 'info',
  AVALIADA: 'success',
  FALHA_INFRA: 'warning',
}

export function SubmissionStateBadge({ state }: { state: SubmissionState }) {
  return <StatusBadge tone={TONE[state]}>{SUBMISSION_STATE_LABEL[state]}</StatusBadge>
}
