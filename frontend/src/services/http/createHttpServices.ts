import { createHttpClient, type HttpClient } from '@/lib/http'
import type { Services } from '../contracts'
import {
  batchCreatedDto,
  batchPlanDto,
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
        const { items } = await api.get(ENDPOINTS.questions, questionListDto, {
          ...options,
          query: toQuery(filters),
        })
        return items.map(toSummary)
      },
      get: async (id, options = {}) =>
        toQuestion(await api.get(ENDPOINTS.question(id), questionDto, options)),
      create: (draft) => api.post(ENDPOINTS.questions, createdDto, { body: fromDraft(draft) }),
      createBatch: (draft, count) =>
        api.post(ENDPOINTS.questionBatch, batchCreatedDto, {
          body: { draft: fromDraft(draft), count },
        }),
      planBatch: async (structures, count, options = {}) => {
        const { questions } = await api.post(ENDPOINTS.batchPlan, batchPlanDto, {
          ...options,
          body: { structures, count },
        })
        return questions
      },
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
