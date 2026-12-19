import { describeError, HttpError, type ErrorDescription } from '@/lib/http'

// The shared describer speaks of questions and generation quotas; a student
// submitting code needs other words for the same statuses.
const BY_STATUS: Record<number, { title: string; message: string }> = {
  404: {
    title: 'Não encontrado',
    message: 'A turma ou a atividade não existe, ou você não participa dela. Confira o código.',
  },
  413: {
    title: 'Código grande demais',
    message: 'O arquivo passou do tamanho permitido. Envie só o programa em C.',
  },
  429: {
    title: 'Muitos envios seguidos',
    message: 'Você enviou várias vezes nesta hora. Revise o código e tente de novo em instantes.',
  },
  503: {
    title: 'Correção indisponível',
    message:
      'O servidor ainda não tem o ambiente isolado para corrigir código de aluno. Avise o professor.',
  },
}

export function describeClassroomError(error: unknown): ErrorDescription {
  if (error instanceof HttpError) {
    const known = BY_STATUS[error.status]
    if (known) return { ...known, sessionExpired: false }
  }
  return describeError(error)
}
