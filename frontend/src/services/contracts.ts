import type {
  Generation,
  LibraryFilters,
  LoginCredentials,
  Question,
  QuestionDraft,
  QuestionSummary,
  Registration,
  Statement,
  StructureOption,
  StructureRules,
  Teacher,
} from '@/domain'

export interface CallOptions {
  signal?: AbortSignal
}

export interface ExportedFile {
  filename: string
  blob: Blob
}

export interface Health {
  status: string
  version: string
}

export interface QuestionsService {
  list(filters: LibraryFilters, options?: CallOptions): Promise<QuestionSummary[]>
  get(id: string, options?: CallOptions): Promise<Question>
  create(draft: QuestionDraft): Promise<{ id: string }>
  /** Several questions from one draft, each generated on its own; all or none are created. */
  createBatch(draft: QuestionDraft, count: number): Promise<{ ids: string[] }>
  /** The structures each question of a batch would get. Creates nothing. */
  planBatch(
    structures: StructureRules,
    count: number,
    options?: CallOptions,
  ): Promise<StructureRules[]>
  generation(id: string, options?: CallOptions): Promise<Generation>
  /** Runs the solution again and fills each case's obtained output and result. */
  runTestCases(id: string): Promise<Question>
  approve(id: string): Promise<Question>
  reject(id: string): Promise<Question>
  regenerate(id: string): Promise<{ id: string }>
  /** Hides the question for good. Not while it is still generating. */
  remove(id: string): Promise<void>
  /** Hides every question, or none: refused if any is still generating. */
  removeMany(ids: readonly string[]): Promise<void>
  resume(id: string): Promise<Generation>
  updateStatement(id: string, statement: Statement): Promise<Question>
  exportMoodleXml(ids: readonly string[]): Promise<ExportedFile>
}

// login and register resolve with nothing: the session travels in an HttpOnly
// cookie the browser stores, so the caller refetches currentTeacher instead of
// receiving a token it would have to keep somewhere script can read.
export interface SessionService {
  currentTeacher(options?: CallOptions): Promise<Teacher>
  login(credentials: LoginCredentials, options?: CallOptions): Promise<void>
  register(registration: Registration, options?: CallOptions): Promise<void>
  logout(): Promise<void>
}

export interface SystemService {
  health(options?: CallOptions): Promise<Health>
}

export interface CatalogService {
  structures(options?: CallOptions): Promise<StructureOption[]>
}

export interface Services {
  catalog: CatalogService
  questions: QuestionsService
  session: SessionService
  system: SystemService
}

export type ApiMode = 'mock' | 'http'
