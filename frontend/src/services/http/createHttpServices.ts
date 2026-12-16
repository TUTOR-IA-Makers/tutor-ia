import { createHttpClient, type HttpClient } from '@/lib/http'
import type { Services } from '../contracts'
import {
  createdDto,
  structureCatalogDto,
  emptyDto,
  generationDto,
  healthDto,
  questionDto,
  questionListDto,
  teacherDto,
} from './dto'
import { API_PREFIX, ENDPOINTS } from './endpoints'
import {
  fromCredentials,
  fromDraft,
  fromRegistration,
  fromStatement,
  toGeneration,
  toQuery,
  toQuestion,
  toSummary,
} from './mappers'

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
