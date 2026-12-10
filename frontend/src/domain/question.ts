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

export interface TestCase {
  id: string
  input: string
  expectedOutput: string
  actualOutput: string | null
  passed: boolean | null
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

export interface Example {
  input: string
  output: string
}

/** How many test cases fill the statement's input and output. */
export const STATEMENT_EXAMPLE_COUNT = 2

/** The statement with its input and output filled by the first test cases, one
    blank line between cases. Expected outputs come from running the solution,
    never from the model. Without test cases the statement is left as it is. */
export function withTestCaseExamples(
  statement: Statement,
  testCases: readonly TestCase[],
): Statement {
  const first = testCases.slice(0, STATEMENT_EXAMPLE_COUNT)
  if (first.length === 0) return statement
  return {
    ...statement,
    input: first.map(({ input }) => input).join('\n\n'),
    output: first.map(({ expectedOutput }) => expectedOutput).join('\n\n'),
  }
}
