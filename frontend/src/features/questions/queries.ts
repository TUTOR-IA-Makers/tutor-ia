import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import { isFinished, type LibraryFilters } from '@/domain'
import { useServices } from '@/services'
import { questionKeys } from './queryKeys'

export const GENERATION_POLL_MS = 1500

export function useQuestionList(filters: LibraryFilters) {
  const { questions } = useServices()
  return useQuery({
    queryKey: questionKeys.list(filters),
    queryFn: ({ signal }) => questions.list(filters, { signal }),
    placeholderData: keepPreviousData,
    // A question can reach the library still generating; keep the cards moving
    // until none is, then stop asking.
    refetchInterval: (query) =>
      query.state.data?.items.some(({ status }) => status === 'GERANDO')
        ? GENERATION_POLL_MS
        : false,
  })
}

export function useQuestion(id: string) {
  const { questions } = useServices()
  return useQuery({
    queryKey: questionKeys.detail(id),
    queryFn: ({ signal }) => questions.get(id, { signal }),
  })
}

export function useGeneration(id: string, enabled = true) {
  const { questions } = useServices()
  return useQuery({
    queryKey: questionKeys.generation(id),
    queryFn: ({ signal }) => questions.generation(id, { signal }),
    enabled,
    refetchInterval: (query) =>
      query.state.data && isFinished(query.state.data) ? false : GENERATION_POLL_MS,
  })
}

/** Several questions at once, sharing the cache of `useQuestion`. */
export function useQuestions(ids: readonly string[]) {
  const { questions } = useServices()
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: questionKeys.detail(id),
      queryFn: ({ signal }: { signal: AbortSignal }) => questions.get(id, { signal }),
    })),
  })
}
