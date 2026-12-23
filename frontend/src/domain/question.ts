import type { DifficultyRange } from './difficulty'
import type { StructureRules } from './structures'

export const QUESTION_STATUSES = [
  'GERANDO',
  'GERADA',
  'FALHOU_VERIFICACAO',
  'APROVADA',
  'REJEITADA',
] as const

export type QuestionStatus = (typeof QUESTION_STATUSES)[number]

export interface Statement {
  text: string
  input: string
  output: string
  example: Example | null
}

export type CaseVisibility = 'publico' | 'privado'

/** The most test cases a question may have: the generation form's ceiling and the server's. */
export const MAX_TEST_CASES = 20

export interface TestCase {
  id: string
  input: string
  expectedOutput: string
  actualOutput: string | null
  passed: boolean | null
  /** How long the last run of the case took, in ms. Informative only; null before a run. */
  timeMs: number | null
  /** Public cases are the examples a student sees; private ones only give a verdict. */
  visibility: CaseVisibility
}

// The server's default when a case was never relabelled
// (backend/src/codeexpert/domain.py, `default_visibility`): the first three are
// public, never the last one.
const PUBLIC_CASE_LIMIT = 3

export function defaultVisibility(index: number, count: number): CaseVisibility {
  return index < PUBLIC_CASE_LIMIT && index < count - 1 ? 'publico' : 'privado'
}

export interface ConstraintCheck {
  structureId: string
  rule: keyof StructureRules
  satisfied: boolean
  detail: string | null
}

export interface Compilation {
  command: string
  succeeded: boolean
  message: string
}

export interface QuestionSummary {
  id: string
  code: string
  title: string
  description: string
  contentId: string
  difficulty: DifficultyRange
  status: QuestionStatus
  testCaseCount: number
  /** ISO 8601, when the teacher asked for the question. */
  createdAt: string
}

export interface Question extends QuestionSummary {
  statement: Statement
  solution: string | null
  testCases: TestCase[]
  structures: StructureRules
  constraints: ConstraintCheck[]
  compilation: Compilation | null
  failureReason: string | null
}

export interface QuestionDraft {
  contentId: string
  difficulty: DifficultyRange
  testCaseCount: number
  testCaseHints: string
  context: string
  structures: StructureRules
}

export function isQuestionStatus(value: unknown): value is QuestionStatus {
  return typeof value === 'string' && (QUESTION_STATUSES as readonly string[]).includes(value)
}

export function passedCount(testCases: readonly TestCase[]): number {
  return testCases.filter((testCase) => testCase.passed === true).length
}

/** "4 de 6 casos passaram", or null before the cases have run. */
export function runSummary(testCases: readonly TestCase[]): string | null {
  if (!testCases.some((testCase) => testCase.passed !== null)) return null
  return `${String(passedCount(testCases))} de ${String(testCases.length)} casos passaram`
}

export interface Example {
  input: string
  output: string
}
