// Classes, sections, lists, materials, activities and submissions (ADR-0027, ADR-0028). Plain data and pure rules;
// the API decides what each role may see, and these types say so with null.

export const SUBMISSION_STATES = ['ENFILEIRADA', 'AVALIANDO', 'AVALIADA', 'FALHA_INFRA'] as const
export type SubmissionState = (typeof SUBMISSION_STATES)[number]

export interface ClassroomSummary {
  id: string
  name: string
  teacherName: string
  /** Only for the teacher who runs the class. */
  joinCode: string | null
  /** Only for the teacher. */
  studentCount: number | null
  activityCount: number
  unitCount: number
}

export interface ActivitySummary {
  id: string
  /** Null for an activity published before lists existed. */
  unitId: string | null
  title: string
  publishedAt: string
  /** The structures the solution must use, by the API's ids. */
  required: string[]
  /** Whether the student solved the example's practice; null for the teacher. */
  practiced: boolean | null
  submissionCount: number
  /** The student's best grade; null for the teacher or before a grade. */
  bestGrade: number | null
}

export interface StudentRow {
  name: string
  enrolledAt: string
}

export const MATERIAL_KINDS = ['link', 'texto', 'arquivo'] as const
export type MaterialKind = (typeof MATERIAL_KINDS)[number]

export interface Material {
  id: string
  sectionId: string
  title: string
  kind: MaterialKind
  url: string | null
  body: string
  fileName: string | null
  contentType: string | null
  size: number | null
  createdAt: string
}

/** A list: questions answered one at a time, in the teacher's order. Only questions. */
export interface Unit {
  id: string
  classroomId: string
  classroomName: string
  sectionId: string
  sectionTitle: string
  title: string
  description: string
  questions: ActivitySummary[]
}

export type SectionItem = { kind: 'lista'; unit: Unit } | { kind: 'material'; material: Material }

/** A part of the class (a week, a topic): its materials and lists, in the teacher's order. */
export interface Section {
  id: string
  title: string
  description: string
  items: SectionItem[]
}

export interface NewSection {
  title: string
  description: string
}

export interface NewUnit {
  title: string
  description: string
}

export type NewMaterial =
  | { kind: 'link'; title: string; url: string; body: string }
  | { kind: 'texto'; title: string; body: string }

export interface ClassroomDetail extends ClassroomSummary {
  sections: Section[]
  /** Every activity, newest first, including those in no list. */
  activities: ActivitySummary[]
  /** The roster. Only for the teacher. */
  students: StudentRow[] | null
}

export interface SubmissionSummary {
  id: string
  submittedAt: string
  state: SubmissionState
  grade: number | null
}

export interface StudentResult {
  studentName: string
  submissionCount: number
  bestGrade: number | null
  lastState: SubmissionState | null
  lastSubmissionId: string | null
}

export interface Activity {
  id: string
  classroomId: string
  classroomName: string
  unitId: string | null
  unitTitle: string | null
  title: string
  publishedAt: string
  statement: string
  inputDescription: string
  outputDescription: string
  /** The public cases only. */
  examples: { input: string; output: string }[]
  caseCount: number
  structures: { required: string[]; forbidden: string[] }
  scopePenalty: number
  /** Whether the student solved the example's practice; null for the teacher. */
  practiced: boolean | null
  /** The student's own submissions, newest first. Empty for the teacher. */
  submissions: SubmissionSummary[]
  /** Every student's standing. Only for the teacher. */
  results: StudentResult[] | null
}

export interface CaseResult {
  number: number
  visibility: 'publico' | 'privado'
  passed: boolean
  timedOut: boolean
  /** Finished in time but exited non-zero (segfault, abort): fails whatever it printed. */
  crashed: boolean
  /** Null for a private case seen by the student. */
  input: string | null
  expectedOutput: string | null
  actualOutput: string | null
}

export interface ScopeCheck {
  structureId: string
  rule: 'required' | 'forbidden'
  satisfied: boolean
  detail: string
}

export interface Submission {
  id: string
  activityId: string
  studentName: string
  submittedAt: string
  state: SubmissionState
  source: string
  failureReason: string | null
  compiled: boolean | null
  compilerOutput: string | null
  grade: number | null
  functionalScore: number | null
  scopePenaltyApplied: number | null
  passedCount: number | null
  caseCount: number | null
  cases: CaseResult[]
  scope: ScopeCheck[]
}

export interface ActivityPublication {
  questionId: string
  /** Share of the grade a scope violation takes away, 0 to 1. */
  scopePenalty: number
}

export const DEFAULT_SCOPE_PENALTY = 0.5

/** Still waiting for the grader: the screen keeps polling. */
export function isPending(state: SubmissionState): boolean {
  return state === 'ENFILEIRADA' || state === 'AVALIANDO'
}

export function formatGrade(grade: number | null): string {
  if (grade === null) return '—'
  return grade.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })
}

export function formatPercent(share: number): string {
  return `${String(Math.round(share * 100))}%`
}

export const SUBMISSION_STATE_LABEL: Record<SubmissionState, string> = {
  ENFILEIRADA: 'Na fila',
  AVALIANDO: 'Avaliando',
  AVALIADA: 'Avaliada',
  FALHA_INFRA: 'Não avaliada',
}

// Join codes are read aloud and copied from a projector: no 0/O or 1/I.
export const JOIN_CODE_PATTERN = /^[A-Z0-9-]{4,32}$/

export function normalizeJoinCode(code: string): string {
  return code.trim().toUpperCase()
}

export type GradeTone = 'success' | 'warning' | 'danger'

/** The colour a grade is shown in: 7 or more passes, 5 is a warning, below fails. */
export function gradeTone(grade: number): GradeTone {
  if (grade >= 7) return 'success'
  if (grade >= 5) return 'warning'
  return 'danger'
}

export type ActivityProgress = 'nova' | 'aguardando' | 'avaliada'

/** Where a student stands on an activity, from what the class page knows. */
export function activityProgress(activity: ActivitySummary): ActivityProgress {
  if (activity.submissionCount === 0) return 'nova'
  return activity.bestGrade === null ? 'aguardando' : 'avaliada'
}

/** How far the student is in a list: questions sent and the mean of their best grades. */
export function unitProgress(unit: Unit): { total: number; sent: number; mean: number | null } {
  const questions = unit.questions
  const grades = questions.map((q) => q.bestGrade).filter((grade) => grade !== null)
  return {
    total: questions.length,
    sent: questions.filter((q) => q.submissionCount > 0).length,
    mean: grades.length ? grades.reduce((sum, grade) => sum + grade, 0) / grades.length : null,
  }
}

export function formatBytes(size: number): string {
  if (size < 1024) return `${String(size)} B`
  if (size < 1024 * 1024)
    return `${(size / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} KB`
  return `${(size / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
}

/** What a teacher may upload, mirrored from the API's list (ADR-0028). */
export const MATERIAL_FILE_EXTENSIONS = [
  'pdf',
  'pptx',
  'ppt',
  'odp',
  'docx',
  'png',
  'jpg',
  'jpeg',
  'txt',
  'c',
  'h',
] as const

export const MATERIAL_MAX_BYTES = 20 * 1024 * 1024

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

/** Why a file cannot be uploaded, in the teacher's words; the API checks again. */
export function materialFileProblem(name: string, size: number): string | undefined {
  if (!(MATERIAL_FILE_EXTENSIONS as readonly string[]).includes(extensionOf(name))) {
    return `Este tipo de arquivo não é aceito. Envie ${MATERIAL_FILE_EXTENSIONS.join(', ')}.`
  }
  if (size === 0) return 'O arquivo está vazio.'
  if (size > MATERIAL_MAX_BYTES) {
    return `O arquivo tem ${formatBytes(size)}; o limite é ${formatBytes(MATERIAL_MAX_BYTES)}.`
  }
  return undefined
}
