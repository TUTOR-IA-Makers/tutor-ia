import type { QuestionStatus } from './question'

export const GENERATION_STEPS = [
  {
    id: 'statement',
    label: 'Criar enunciado',
    headline: 'Escrevendo o enunciado',
    description:
      'Estamos redigindo o enunciado a partir do conteúdo e das regras que você escolheu.',
    recovery:
      'O enunciado não ficou pronto. Gere de novo. Se repetir, encurte o contexto ou as dicas dos casos de teste.',
  },
  {
    id: 'solution',
    label: 'Gerar solução em C',
    headline: 'Gerando a solução',
    description: 'Estamos escrevendo a solução de referência em C.',
    recovery:
      'A solução de referência não ficou pronta. Gere de novo. Se repetir, revise as estruturas obrigatórias e proibidas.',
  },
  {
    id: 'testcases',
    label: 'Criar casos de teste',
    headline: 'Criando os casos de teste',
    description: 'Estamos criando as entradas que vão exercitar a solução.',
    recovery:
      'As entradas de teste não ficaram prontas. Gere de novo. Se repetir, peça menos casos de teste.',
  },
  {
    id: 'verification',
    label: 'Compilar e testar',
    headline: 'Verificando a solução',
    description: 'Estamos compilando o código e executando os casos de teste.',
    recovery:
      'A solução não compilou, não terminou em algum caso ou não respeitou as estruturas pedidas. Gere de novo. Se repetir, revise as regras de estruturas.',
  },
  {
    id: 'export',
    label: 'Preparar exportação',
    headline: 'Preparando a exportação',
    description: 'Estamos montando a questão no formato do Moodle.',
    recovery:
      'A questão foi verificada, mas o arquivo do Moodle não foi montado. Gere de novo. Se repetir, avise a equipe do Milani.',
  },
] as const

export type GenerationStep = (typeof GENERATION_STEPS)[number]
export type GenerationStepId = GenerationStep['id']

export interface Generation {
  questionId: string
  runId: string
  status: QuestionStatus
  completedSteps: number
  failureReason: string | null
  resumable: boolean
  /** The step the backend says was running when the job stopped, when it says so. */
  stoppedAt?: GenerationStepId
}

/**
 * The backend's job steps (`JobRecord.step`) on the five steps of this screen.
 * The scope check has no slot of its own: a violation is a verification failure,
 * so it maps to "Compilar e testar" and not to the step that would come next.
 */
const JOB_STEPS: Readonly<Record<string, GenerationStepId>> = {
  statement: 'statement',
  code: 'solution',
  scope: 'verification',
  inputs: 'testcases',
  testcases: 'verification',
  export: 'export',
}

export function stepFromJob(step: string | null | undefined): GenerationStepId | undefined {
  return step ? JOB_STEPS[step] : undefined
}

function stopIndex(generation: Generation): number {
  const reported = generation.stoppedAt
    ? GENERATION_STEPS.findIndex((step) => step.id === generation.stoppedAt)
    : -1
  if (reported >= 0) return reported
  // No step reported (older backend, mock): the first step not completed.
  return Math.min(generation.completedSteps, GENERATION_STEPS.length - 1)
}

export type StepState = 'done' | 'current' | 'pending' | 'failed'

export function isFinished(generation: Pick<Generation, 'status'>): boolean {
  return generation.status !== 'GERANDO'
}

export function currentStep(generation: Generation): GenerationStep | null {
  if (generation.status !== 'GERANDO') return null
  return GENERATION_STEPS[Math.min(generation.completedSteps, GENERATION_STEPS.length - 1)] ?? null
}

export function stepState(generation: Generation, index: number): StepState {
  if (generation.status === 'FALHOU_VERIFICACAO') {
    if (index === stopIndex(generation)) return 'failed'
    return index < generation.completedSteps ? 'done' : 'pending'
  }
  if (index < generation.completedSteps) return 'done'
  if (index > generation.completedSteps) return 'pending'
  return generation.status === 'GERANDO' ? 'current' : 'done'
}

export function progressPercent(generation: Generation): number {
  if (generation.status !== 'GERANDO' && generation.status !== 'FALHOU_VERIFICACAO') return 100
  return Math.round((generation.completedSteps / GENERATION_STEPS.length) * 100)
}

export function failedStep(generation: Generation): GenerationStep | null {
  if (generation.status !== 'FALHOU_VERIFICACAO') return null
  return GENERATION_STEPS[stopIndex(generation)] ?? null
}

export function stepPosition(step: GenerationStep): number {
  return GENERATION_STEPS.findIndex((item) => item.id === step.id) + 1
}

const TRACE = /Traceback \(most recent call last\)|^\s+at \S|File "[^"]+", line \d+/m
const SUMMARY_MAX = 240

export function failureSummary(reason: string | null): string | null {
  if (!reason || TRACE.test(reason)) return null
  const line = reason
    .split('\n')
    .map((part) => part.trim())
    .find((part) => part.length > 0)
  if (!line) return null
  return line.length > SUMMARY_MAX ? `${line.slice(0, SUMMARY_MAX - 1).trimEnd()}…` : line
}
