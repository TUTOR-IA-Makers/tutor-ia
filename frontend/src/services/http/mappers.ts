import {
  stepFromJob,
  type Activity,
  type ClassroomDetail,
  type ActivitySummary,
  type ClassroomSummary,
  type Material,
  type Section,
  type Unit,
  type Submission,
  type Generation,
  type LibraryFilters,
  type LoginCredentials,
  type Question,
  type QuestionDraft,
  type QuestionSummary,
  type Registration,
  type Statement,
} from '@/domain'
import type { Query } from '@/lib/http'
import type {
  ActivityDto,
  ActivitySummaryDto,
  ClassroomDetailDto,
  ClassroomSummaryDto,
  GenerationDto,
  MaterialDto,
  QuestionDto,
  QuestionSummaryDto,
  SectionDto,
  SubmissionDto,
  UnitDto,
} from './dto'

export function toSummary(dto: QuestionSummaryDto): QuestionSummary {
  return {
    id: dto.id,
    code: dto.code,
    title: dto.title,
    description: dto.description,
    contentId: dto.content_id,
    difficulty: { min: dto.difficulty_min, max: dto.difficulty_max },
    status: dto.status,
    testCaseCount: dto.test_case_count,
    createdAt: dto.created_at,
  }
}

export function toQuestion(dto: QuestionDto): Question {
  return {
    ...toSummary(dto),
    statement: dto.statement,
    solution: dto.solution,
    testCases: dto.test_cases.map((testCase) => ({
      id: testCase.id,
      input: testCase.input,
      expectedOutput: testCase.expected_output,
      actualOutput: testCase.actual_output,
      passed: testCase.passed,
      timeMs: testCase.time_ms,
      visibility: testCase.visibility,
    })),
    structures: dto.structures,
    constraints: dto.constraints.map((check) => ({
      structureId: check.structure_id,
      rule: check.rule,
      satisfied: check.satisfied,
      detail: check.detail,
    })),
    compilation: dto.compilation,
    failureReason: dto.failure_reason,
  }
}

export function toGeneration(dto: GenerationDto): Generation {
  return {
    questionId: dto.question_id,
    runId: dto.run_id,
    status: dto.status,
    completedSteps: dto.completed_steps,
    failureReason: dto.failure_reason,
    resumable: dto.job?.resumable ?? false,
    ...stoppedAt(dto),
  }
}

function stoppedAt(dto: GenerationDto): Pick<Generation, 'stoppedAt'> {
  const step = stepFromJob(dto.job?.step)
  return step ? { stoppedAt: step } : {}
}

export function fromDraft(draft: QuestionDraft) {
  return {
    content_id: draft.contentId,
    difficulty_min: draft.difficulty.min,
    difficulty_max: draft.difficulty.max,
    test_case_count: draft.testCaseCount,
    test_case_hints: draft.testCaseHints.trim() || null,
    context: draft.context.trim() || null,
    structures: draft.structures,
  }
}

// Explicit field lists, not spreads: a property added to the domain type later
// must not reach the wire without someone choosing to send it.
export function fromCredentials({ email, password }: LoginCredentials) {
  return { email, password }
}

export function fromRegistration(registration: Registration) {
  return {
    name: registration.name,
    email: registration.email,
    password: registration.password,
    invite_code: registration.inviteCode,
    role: registration.role,
  }
}

export function toClassroomSummary(dto: ClassroomSummaryDto): ClassroomSummary {
  return {
    id: dto.id,
    name: dto.name,
    teacherName: dto.teacher_name,
    joinCode: dto.join_code,
    studentCount: dto.student_count,
    activityCount: dto.activity_count,
    unitCount: dto.unit_count,
  }
}

function toActivitySummary(dto: ActivitySummaryDto): ActivitySummary {
  return {
    id: dto.id,
    unitId: dto.unit_id,
    title: dto.title,
    publishedAt: dto.published_at,
    required: dto.required,
    practiced: dto.practiced,
    submissionCount: dto.submission_count,
    bestGrade: dto.best_grade,
  }
}

export function toMaterial(dto: MaterialDto): Material {
  return {
    id: dto.id,
    sectionId: dto.section_id,
    title: dto.title,
    kind: dto.kind,
    url: dto.url,
    body: dto.body,
    fileName: dto.file_name,
    contentType: dto.content_type,
    size: dto.size,
    createdAt: dto.created_at,
  }
}

export function toUnit(dto: UnitDto): Unit {
  return {
    id: dto.id,
    classroomId: dto.classroom_id,
    classroomName: dto.classroom_name,
    sectionId: dto.section_id,
    sectionTitle: dto.section_title,
    title: dto.title,
    description: dto.description,
    questions: dto.questions.map(toActivitySummary),
  }
}

export function toSection(dto: SectionDto): Section {
  return {
    id: dto.id,
    title: dto.title,
    description: dto.description,
    // The API sets exactly one of the two; an item with neither is dropped, not invented.
    items: dto.items.flatMap((item): Section['items'] => {
      if (item.kind === 'lista' && item.unit) return [{ kind: 'lista', unit: toUnit(item.unit) }]
      if (item.kind === 'material' && item.material) {
        return [{ kind: 'material', material: toMaterial(item.material) }]
      }
      return []
    }),
  }
}

export function toClassroomDetail(dto: ClassroomDetailDto): ClassroomDetail {
  return {
    ...toClassroomSummary(dto),
    sections: dto.sections.map(toSection),
    activities: dto.activities.map(toActivitySummary),
    students:
      dto.students?.map((student) => ({ name: student.name, enrolledAt: student.enrolled_at })) ??
      null,
  }
}

export function toActivity(dto: ActivityDto): Activity {
  return {
    id: dto.id,
    classroomId: dto.classroom_id,
    classroomName: dto.classroom_name,
    unitId: dto.unit_id,
    unitTitle: dto.unit_title,
    title: dto.title,
    publishedAt: dto.published_at,
    statement: dto.statement,
    inputDescription: dto.input_description,
    outputDescription: dto.output_description,
    examples: dto.examples,
    caseCount: dto.case_count,
    structures: dto.structures,
    scopePenalty: dto.scope_penalty,
    practiced: dto.practiced,
    submissions: dto.submissions.map((item) => ({
      id: item.id,
      submittedAt: item.submitted_at,
      state: item.state,
      grade: item.grade,
    })),
    results:
      dto.results?.map((row) => ({
        studentName: row.student_name,
        submissionCount: row.submission_count,
        bestGrade: row.best_grade,
        lastState: row.last_state,
        lastSubmissionId: row.last_submission_id,
      })) ?? null,
  }
}

export function toSubmission(dto: SubmissionDto): Submission {
  return {
    id: dto.id,
    activityId: dto.activity_id,
    studentName: dto.student_name,
    submittedAt: dto.submitted_at,
    state: dto.state,
    source: dto.source,
    failureReason: dto.failure_reason,
    compiled: dto.compiled,
    compilerOutput: dto.compiler_output,
    grade: dto.grade,
    functionalScore: dto.functional_score,
    scopePenaltyApplied: dto.scope_penalty_applied,
    passedCount: dto.passed_count,
    caseCount: dto.case_count,
    cases: dto.cases.map((item) => ({
      number: item.number,
      visibility: item.visibility,
      passed: item.passed,
      timedOut: item.timed_out,
      crashed: item.crashed,
      input: item.input,
      expectedOutput: item.expected_output,
      actualOutput: item.actual_output,
    })),
    scope: dto.scope.map((check) => ({
      structureId: check.structure_id,
      rule: check.rule,
      satisfied: check.satisfied,
      detail: check.detail,
    })),
  }
}

export function fromStatement(statement: Statement) {
  return statement
}

// MAX_PAGE_SIZE in backend/src/codeexpert/api/library.py.
export const LIBRARY_PAGE_SIZE = 100

export function toQuery(filters: LibraryFilters): Query {
  return {
    q: filters.search.trim(),
    content: filters.contentIds,
    difficulty: filters.difficulties,
    status: filters.statuses,
    // The screen has no pages yet; ask for the server's largest page.
    page_size: LIBRARY_PAGE_SIZE,
  }
}
