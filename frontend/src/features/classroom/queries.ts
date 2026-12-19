import { useQueries, useQuery } from '@tanstack/react-query'
import { isPending } from '@/domain'
import { useServices } from '@/services'
import { classroomKeys } from './queryKeys'

export const GRADING_POLL_MS = 1500

export function useClassrooms() {
  const { classroom } = useServices()
  return useQuery({
    queryKey: classroomKeys.lists(),
    queryFn: ({ signal }) => classroom.list({ signal }),
  })
}

export function useClassroom(id: string) {
  const { classroom } = useServices()
  return useQuery({
    queryKey: classroomKeys.detail(id),
    queryFn: ({ signal }) => classroom.get(id, { signal }),
  })
}

/**
 * Every class's detail at once, for the student's home: where to pick up and
 * how far they are needs each class's lists. Shares the cache with `useClassroom`.
 */
export function useClassroomDetails(ids: readonly string[]) {
  const { classroom } = useServices()
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: classroomKeys.detail(id),
      queryFn: ({ signal }: { signal: AbortSignal }) => classroom.get(id, { signal }),
    })),
    combine: (results) => ({
      data: results.flatMap((result) => (result.data ? [result.data] : [])),
      isPending: results.some((result) => result.isPending),
      error: results.find((result) => result.error)?.error ?? null,
      refetch: () => {
        for (const result of results) void result.refetch()
      },
    }),
  })
}

export function useUnit(id: string | null) {
  const { classroom } = useServices()
  return useQuery({
    queryKey: classroomKeys.unit(id ?? ''),
    queryFn: ({ signal }) => classroom.unit(id ?? '', { signal }),
    enabled: id !== null && id !== '',
  })
}

export function useActivity(id: string) {
  const { classroom } = useServices()
  return useQuery({
    queryKey: classroomKeys.activity(id),
    queryFn: ({ signal }) => classroom.activity(id, { signal }),
    // The student's list shows submissions still in the queue; keep it moving.
    refetchInterval: (query) =>
      query.state.data?.submissions.some(({ state }) => isPending(state)) ? GRADING_POLL_MS : false,
  })
}

export function useSubmission(id: string) {
  const { classroom } = useServices()
  return useQuery({
    queryKey: classroomKeys.submission(id),
    queryFn: ({ signal }) => classroom.submission(id, { signal }),
    refetchInterval: (query) =>
      query.state.data && !isPending(query.state.data.state) ? false : GRADING_POLL_MS,
  })
}
