import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { useToast } from '@/components/ui'
import type { Question, QuestionDraft, Statement } from '@/domain'
import { describeError, isHttpStatus } from '@/lib/http'
import { useServices } from '@/services'
import { questionKeys } from './queryKeys'

function useOnError(id?: string) {
  const client = useQueryClient()
  const toast = useToast()
  return (error: unknown) => {
    if (isHttpStatus(error, 409)) {
      if (id) void client.invalidateQueries({ queryKey: questionKeys.detail(id) })
      void client.invalidateQueries({ queryKey: questionKeys.lists() })
    }
    const { title, message } = describeError(error)
    toast.show({ tone: 'danger', title, description: message })
  }
}

function storeQuestion(client: QueryClient, question: Question) {
  client.setQueryData(questionKeys.detail(question.id), question)
  void client.invalidateQueries({ queryKey: questionKeys.lists() })
}

export function useCreateQuestion() {
  const { questions } = useServices()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (draft: QuestionDraft) => questions.create(draft),
    onSuccess: () => client.invalidateQueries({ queryKey: questionKeys.lists() }),
  })
}

export function useCreateQuestionBatch() {
  const { questions } = useServices()
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ draft, count }: { draft: QuestionDraft; count: number }) =>
      questions.createBatch(draft, count),
    onSuccess: () => client.invalidateQueries({ queryKey: questionKeys.lists() }),
  })
}

export function useRunTestCases(id: string) {
  const { questions } = useServices()
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => questions.runTestCases(id),
    onSuccess: (question) => {
      storeQuestion(client, question)
    },
    onError: useOnError(id),
  })
}

export function useApproveQuestion(id: string) {
  const { questions } = useServices()
  const client = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: () => questions.approve(id),
    onSuccess: (question) => {
      storeQuestion(client, question)
      toast.show({
        tone: 'success',
        title: 'Questão aprovada',
      })
    },
    onError: useOnError(id),
  })
}

export function useRejectQuestion(id: string) {
  const { questions } = useServices()
  const client = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: () => questions.reject(id),
    onSuccess: (question) => {
      storeQuestion(client, question)
      toast.show({ tone: 'info', title: 'Questão rejeitada' })
    },
    onError: useOnError(id),
  })
}

export function useRegenerateQuestion(id: string) {
  const { questions } = useServices()
  const client = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: () => questions.regenerate(id),
    // The server starts a new question and leaves this one as it was.
    onSuccess: async (created) => {
      void client.invalidateQueries({ queryKey: questionKeys.lists() })
      toast.show({ tone: 'info', title: 'Gerando a questão de novo' })
      await navigate(`/questoes/${encodeURIComponent(created.id)}`)
    },
    onError: useOnError(id),
  })
}

export function useDeleteQuestion(id: string) {
  const { questions } = useServices()
  const client = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: () => questions.remove(id),
    onSuccess: async () => {
      client.removeQueries({ queryKey: questionKeys.detail(id) })
      void client.invalidateQueries({ queryKey: questionKeys.lists() })
      toast.show({ tone: 'info', title: 'Questão excluída' })
      await navigate('/biblioteca')
    },
    onError: useOnError(id),
  })
}

export function useDeleteQuestions() {
  const { questions } = useServices()
  const client = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: (ids: readonly string[]) => questions.removeMany(ids),
    onSuccess: (_, ids) => {
      for (const id of ids) client.removeQueries({ queryKey: questionKeys.detail(id) })
      void client.invalidateQueries({ queryKey: questionKeys.lists() })
      toast.show({
        tone: 'info',
        title: ids.length === 1 ? 'Questão excluída' : `${String(ids.length)} questões excluídas`,
      })
    },
    onError: useOnError(),
  })
}

export function useResumeGeneration(id: string) {
  const { questions } = useServices()
  const client = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: () => questions.resume(id),
    onSuccess: async (generation) => {
      client.setQueryData(questionKeys.generation(id), generation)
      await client.invalidateQueries({ queryKey: questionKeys.detail(id) })
      void client.invalidateQueries({ queryKey: questionKeys.lists() })
      toast.show({
        tone: 'info',
        title: 'Geração retomada',
      })
    },
    onError: useOnError(id),
  })
}

export function useUpdateStatement(id: string) {
  const { questions } = useServices()
  const client = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: (statement: Statement) => questions.updateStatement(id, statement),
    onSuccess: (question) => {
      storeQuestion(client, question)
      toast.show({ tone: 'success', title: 'Enunciado salvo' })
    },
    onError: useOnError(id),
  })
}

export function useExportMoodleXml() {
  const { questions } = useServices()
  return useMutation({
    mutationFn: (ids: readonly string[]) => questions.exportMoodleXml(ids),
    onError: useOnError(),
  })
}
