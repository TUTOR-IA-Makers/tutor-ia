import { createHttpClient, type HttpClient } from '@/lib/http'
import type { Services } from '../contracts'
import {
  activityDto,
  classroomDetailDto,
  classroomListDto,
  classroomSummaryDto,
  createdDto,
  structureCatalogDto,
  emptyDto,
  generationDto,
  healthDto,
  materialDto,
  practiceResultDto,
  questionDto,
  questionListDto,
  sectionDto,
  submissionDto,
  teacherDto,
  unitDto,
} from './dto'
import { API_PREFIX, ENDPOINTS } from './endpoints'
import {
  fromCredentials,
  fromDraft,
  fromRegistration,
  fromStatement,
  toActivity,
  toClassroomDetail,
  toClassroomSummary,
  toGeneration,
  toMaterial,
  toQuery,
  toQuestion,
  toSection,
  toSubmission,
  toSummary,
  toUnit,
} from './mappers'

const UPLOAD_TIMEOUT_MS = 5 * 60_000

export interface HttpServicesConfig {
  baseUrl?: string
  timeoutMs?: number
}

export function createHttpServices({
  baseUrl = API_PREFIX,
  timeoutMs,
}: HttpServicesConfig = {}): Services {
  const config = timeoutMs === undefined ? {} : { timeoutMs }
  const api: HttpClient = createHttpClient({ baseUrl, ...config })
  const root: HttpClient = createHttpClient(config)

  return {
    classroom: {
      list: async (options = {}) =>
        (await api.get(ENDPOINTS.classes, classroomListDto, options)).map(toClassroomSummary),
      get: async (id, options = {}) =>
        toClassroomDetail(await api.get(ENDPOINTS.classroom(id), classroomDetailDto, options)),
      create: async (name) =>
        toClassroomDetail(
          await api.post(ENDPOINTS.classes, classroomDetailDto, { body: { name } }),
        ),
      join: async (joinCode) =>
        toClassroomSummary(
          await api.post(ENDPOINTS.enrollments, classroomSummaryDto, {
            body: { join_code: joinCode },
          }),
        ),
      createSection: async (classroomId, { title, description }) =>
        toSection(
          await api.post(ENDPOINTS.sections(classroomId), sectionDto, {
            body: { title, description },
          }),
        ),
      createUnit: async (sectionId, { title, description }) =>
        toUnit(
          await api.post(ENDPOINTS.units(sectionId), unitDto, { body: { title, description } }),
        ),
      unit: async (id, options = {}) => toUnit(await api.get(ENDPOINTS.unit(id), unitDto, options)),
      publish: async (unitId, { questionId, scopePenalty }) =>
        toActivity(
          await api.post(ENDPOINTS.activities(unitId), activityDto, {
            body: { question_id: questionId, scope_penalty: scopePenalty },
          }),
        ),
      addMaterial: async (sectionId, material) =>
        toMaterial(await api.post(ENDPOINTS.materials(sectionId), materialDto, { body: material })),
      uploadMaterial: async (sectionId, file, title) =>
        toMaterial(
          await api.post(ENDPOINTS.materialFiles(sectionId), materialDto, {
            file,
            query: { filename: file.name, title },
            // Slides can be large and a classroom connection slow.
            timeoutMs: UPLOAD_TIMEOUT_MS,
          }),
        ),
      deleteMaterial: async (id) => {
        await api.delete(ENDPOINTS.material(id), emptyDto)
      },
      materialFileUrl: (id) => `${baseUrl}${ENDPOINTS.materialFile(id)}`,
      activity: async (id, options = {}) =>
        toActivity(await api.get(ENDPOINTS.activity(id), activityDto, options)),
      practice: async (activityId, answer) => {
        const result = await api.post(ENDPOINTS.practice(activityId), practiceResultDto, {
          body: { answer },
        })
        return { correct: result.correct, firstTime: result.first_time }
      },
      submit: async (activityId, source) =>
        toSubmission(
          await api.post(ENDPOINTS.submissions(activityId), submissionDto, { body: { source } }),
        ),
      submission: async (id, options = {}) =>
        toSubmission(await api.get(ENDPOINTS.submission(id), submissionDto, options)),
    },
    catalog: {
      structures: (options = {}) => api.get(ENDPOINTS.structures, structureCatalogDto, options),
    },
    questions: {
      list: async (filters, options = {}) => {
        const page = await api.get(ENDPOINTS.questions, questionListDto, {
          ...options,
          query: toQuery(filters),
        })
        return {
          items: page.items.map(toSummary),
          counts: {
            contentIds: page.facets.content,
            difficulties: page.facets.difficulty,
            statuses: page.facets.status,
          },
          libraryTotal: page.library_total,
        }
      },
      get: async (id, options = {}) =>
        toQuestion(await api.get(ENDPOINTS.question(id), questionDto, options)),
      create: (draft) => api.post(ENDPOINTS.questions, createdDto, { body: fromDraft(draft) }),
      generation: async (id, options = {}) =>
        toGeneration(await api.get(ENDPOINTS.generation(id), generationDto, options)),
      runTestCases: async (id) => toQuestion(await api.post(ENDPOINTS.testRuns(id), questionDto)),
      approve: async (id) => toQuestion(await api.post(ENDPOINTS.approve(id), questionDto)),
      reject: async (id) => toQuestion(await api.post(ENDPOINTS.reject(id), questionDto)),
      regenerate: (id) => api.post(ENDPOINTS.regenerate(id), createdDto),
      remove: async (id) => {
        await api.delete(ENDPOINTS.question(id), emptyDto)
      },
      removeMany: async (ids) => {
        await api.post(ENDPOINTS.deletions, emptyDto, { body: { question_ids: ids } })
      },
      resume: async (id) => toGeneration(await api.post(ENDPOINTS.resume(id), generationDto)),
      updateStatement: async (id, statement) =>
        toQuestion(
          await api.patch(ENDPOINTS.statement(id), questionDto, { body: fromStatement(statement) }),
        ),
      updateSolution: async (id, code) =>
        toQuestion(await api.patch(ENDPOINTS.solution(id), questionDto, { body: { code } })),
      updateTestCaseInput: async (id, caseId, input) =>
        toQuestion(
          await api.patch(ENDPOINTS.testCase(id, caseId), questionDto, { body: { input } }),
        ),
      addTestCase: async (id, input) =>
        toQuestion(await api.post(ENDPOINTS.testCases(id), questionDto, { body: { input } })),
      removeTestCase: async (id, caseId) =>
        toQuestion(await api.delete(ENDPOINTS.testCase(id, caseId), questionDto)),
      exportMoodleXml: (ids) =>
        api.download(ENDPOINTS.moodleExport, 'questoes_milani.xml', {
          method: 'POST',
          body: { question_ids: ids },
        }),
    },
    session: {
      currentTeacher: (options = {}) => api.get(ENDPOINTS.session, teacherDto, options),
      login: async (credentials, options = {}) => {
        await api.post(ENDPOINTS.session, emptyDto, {
          ...options,
          body: fromCredentials(credentials),
        })
      },
      register: async (registration, options = {}) => {
        await api.post(ENDPOINTS.accounts, emptyDto, {
          ...options,
          body: fromRegistration(registration),
        })
      },
      logout: async () => {
        await api.post(ENDPOINTS.logout, emptyDto)
      },
    },
    system: {
      health: (options = {}) => root.get(ENDPOINTS.health, healthDto, options),
    },
  }
}
