import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { StructureRules } from '@/domain'
import { useServices } from '@/services'

/** The server's plan for a batch; asked only when there is something to share out. */
export function useBatchPlan(structures: StructureRules, count: number) {
  const { questions } = useServices()
  return useQuery({
    queryKey: ['batch-plan', structures, count],
    queryFn: ({ signal }) => questions.planBatch(structures, count, { signal }),
    enabled: count > 1 && structures.required.length > 0,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
  })
}
