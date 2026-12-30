import { z } from 'zod/mini'
import { MATERIAL_KINDS, QUESTION_STATUSES, ROLES, SUBMISSION_STATES } from '@/domain'

export const structureCatalogDto = z
  .array(
    z.object({ id: z.string().check(z.minLength(1)), label: z.string().check(z.minLength(1)) }),
  )
  .check(z.minLength(1))

const status = z.enum(QUESTION_STATUSES)
const rules = z.object({
  required: z.array(z.string()),
  allowed: z.array(z.string()),
  forbidden: z.array(z.string()),
})

export const healthDto = z.object({ status: z.string(), version: z.string() })

export const createdDto = z.object({ id: z.string() })

export const teacherDto = z.object({
  name: z.string(),
  department: z.string(),
  role: z.enum(ROLES),
})

export const questionSummaryDto = z.object({
  id: z.string(),
  code: z.string(),
  title: z.string(),
  description: z.string(),
  content_id: z.string(),
  difficulty_min: z.number(),
  difficulty_max: z.number(),
  status,
  test_case_count: z.number(),
  created_at: z.string(),
})

const counts = z.record(z.string(), z.number())

export const questionListDto = z.object({
  items: z.array(questionSummaryDto),
  facets: z.object({ content: counts, difficulty: counts, status: counts }),
  library_total: z.number(),
})

export const questionDto = z.extend(questionSummaryDto, {
  statement: z.object({
    text: z.string(),
    input: z.string(),
    output: z.string(),
    example: z.nullable(z.object({ input: z.string(), output: z.string() })),
  }),
  solution: z.nullable(z.string()),
  test_cases: z.array(
    z.object({
      id: z.string(),
      input: z.string(),
      expected_output: z.string(),
      actual_output: z.nullable(z.string()),
      passed: z.nullable(z.boolean()),
      time_ms: z.nullable(z.number()),
      visibility: z.enum(['publico', 'privado']),
    }),
  ),
  structures: rules,
  constraints: z.array(
    z.object({
      structure_id: z.string(),
      rule: z.enum(['required', 'allowed', 'forbidden']),
      satisfied: z.boolean(),
      detail: z.nullable(z.string()),
    }),
  ),
  compilation: z.nullable(
    z.object({ command: z.string(), succeeded: z.boolean(), message: z.string() }),
  ),
  failure_reason: z.nullable(z.string()),
})

export const generationDto = z.object({
  question_id: z.string(),
  run_id: z.string(),
  status,
  completed_steps: z.number(),
  failure_reason: z.nullable(z.string()),
  job: z.optional(z.object({ resumable: z.boolean(), step: z.optional(z.nullable(z.string())) })),
})

export const emptyDto = z.optional(z.unknown())

export type QuestionSummaryDto = z.infer<typeof questionSummaryDto>
export type QuestionDto = z.infer<typeof questionDto>
export type GenerationDto = z.infer<typeof generationDto>

// ── Classes, activities and submissions (ADR-0027) ──────────────────────────

const submissionState = z.enum(SUBMISSION_STATES)

export const classroomSummaryDto = z.object({
  id: z.string(),
  name: z.string(),
  teacher_name: z.string(),
  join_code: z.nullable(z.string()),
  student_count: z.nullable(z.number()),
  activity_count: z.number(),
  unit_count: z.number(),
})

export const classroomListDto = z.array(classroomSummaryDto)

const activitySummaryDto = z.object({
  id: z.string(),
  unit_id: z.nullable(z.string()),
  title: z.string(),
  published_at: z.string(),
  required: z.array(z.string()),
  practiced: z.nullable(z.boolean()),
  submission_count: z.number(),
  best_grade: z.nullable(z.number()),
})

export const materialDto = z.object({
  id: z.string(),
  section_id: z.string(),
  title: z.string(),
  kind: z.enum(MATERIAL_KINDS),
  url: z.nullable(z.string()),
  body: z.string(),
  file_name: z.nullable(z.string()),
  content_type: z.nullable(z.string()),
  size: z.nullable(z.number()),
  created_at: z.string(),
})

export const unitDto = z.object({
  id: z.string(),
  classroom_id: z.string(),
  classroom_name: z.string(),
  section_id: z.string(),
  section_title: z.string(),
  title: z.string(),
  description: z.string(),
  questions: z.array(activitySummaryDto),
})

export const sectionDto = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  items: z.array(
    z.object({
      kind: z.enum(['lista', 'material']),
      unit: z.nullable(unitDto),
      material: z.nullable(materialDto),
    }),
  ),
})

export const classroomDetailDto = z.extend(classroomSummaryDto, {
  sections: z.array(sectionDto),
  activities: z.array(activitySummaryDto),
  students: z.nullable(z.array(z.object({ name: z.string(), enrolled_at: z.string() }))),
})

export const activityDto = z.object({
  id: z.string(),
  classroom_id: z.string(),
  classroom_name: z.string(),
  unit_id: z.nullable(z.string()),
  unit_title: z.nullable(z.string()),
  title: z.string(),
  published_at: z.string(),
  statement: z.string(),
  input_description: z.string(),
  output_description: z.string(),
  examples: z.array(z.object({ input: z.string(), output: z.string() })),
  case_count: z.number(),
  structures: z.object({ required: z.array(z.string()), forbidden: z.array(z.string()) }),
  scope_penalty: z.number(),
  practiced: z.nullable(z.boolean()),
  submissions: z.array(
    z.object({
      id: z.string(),
      submitted_at: z.string(),
      state: submissionState,
      grade: z.nullable(z.number()),
    }),
  ),
  results: z.nullable(
    z.array(
      z.object({
        student_name: z.string(),
        submission_count: z.number(),
        best_grade: z.nullable(z.number()),
        last_state: z.nullable(submissionState),
        last_submission_id: z.nullable(z.string()),
      }),
    ),
  ),
})

export const submissionDto = z.object({
  id: z.string(),
  activity_id: z.string(),
  student_name: z.string(),
  submitted_at: z.string(),
  state: submissionState,
  source: z.string(),
  failure_reason: z.nullable(z.string()),
  compiled: z.nullable(z.boolean()),
  compiler_output: z.nullable(z.string()),
  grade: z.nullable(z.number()),
  functional_score: z.nullable(z.number()),
  scope_penalty_applied: z.nullable(z.number()),
  passed_count: z.nullable(z.number()),
  case_count: z.nullable(z.number()),
  cases: z.array(
    z.object({
      number: z.number(),
      visibility: z.enum(['publico', 'privado']),
      passed: z.boolean(),
      timed_out: z.boolean(),
      crashed: z.boolean(),
      input: z.nullable(z.string()),
      expected_output: z.nullable(z.string()),
      actual_output: z.nullable(z.string()),
    }),
  ),
  scope: z.array(
    z.object({
      structure_id: z.string(),
      rule: z.enum(['required', 'forbidden']),
      satisfied: z.boolean(),
      detail: z.string(),
    }),
  ),
})

export const practiceResultDto = z.object({ correct: z.boolean(), first_time: z.boolean() })

export type ClassroomSummaryDto = z.infer<typeof classroomSummaryDto>
export type ClassroomDetailDto = z.infer<typeof classroomDetailDto>
export type ActivityDto = z.infer<typeof activityDto>
export type ActivitySummaryDto = z.infer<typeof activitySummaryDto>
export type MaterialDto = z.infer<typeof materialDto>
export type UnitDto = z.infer<typeof unitDto>
export type SectionDto = z.infer<typeof sectionDto>
export type SubmissionDto = z.infer<typeof submissionDto>
