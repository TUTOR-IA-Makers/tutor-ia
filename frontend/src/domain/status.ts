import type { QuestionStatus } from './question'

export type StatusTone = 'info' | 'warning' | 'success' | 'danger' | 'neutral'
export type QuestionAction =
  'follow' | 'review' | 'edit' | 'approve' | 'reject' | 'regenerate' | 'export' | 'delete'

interface StatusPresentation {
  label: string
  tone: StatusTone
  actions: readonly QuestionAction[]
}

export const STATUS: Record<QuestionStatus, StatusPresentation> = {
  GERANDO: { label: 'Gerando', tone: 'info', actions: ['follow'] },
  GERADA: {
    label: 'Aguardando revisão',
    tone: 'warning',

    actions: ['review', 'edit', 'approve', 'reject', 'regenerate', 'delete'],
  },
  FALHOU_VERIFICACAO: {
    label: 'Falhou na verificação',
    tone: 'danger',

    actions: ['regenerate', 'delete'],
  },
  APROVADA: {
    label: 'Aprovada',
    tone: 'success',

    actions: ['export', 'delete'],
  },
  REJEITADA: {
    label: 'Rejeitada',
    tone: 'neutral',

    actions: ['regenerate', 'delete'],
  },
}

export function can(status: QuestionStatus, action: QuestionAction): boolean {
  return STATUS[status].actions.includes(action)
}
