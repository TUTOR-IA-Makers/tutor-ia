import { DIFFICULTY_BANDS, isBandId, overlapsBand, type DifficultyBandId } from './difficulty'
import { isQuestionStatus, type QuestionStatus, type QuestionSummary } from './question'

// Each list is a set of alternatives: a question passes when it fits any value
// of a list, and every non-empty list. An empty list does not filter.
export interface LibraryFilters {
  search: string
  contentIds: readonly string[]
  difficulties: readonly DifficultyBandId[]
  statuses: readonly QuestionStatus[]
}

export const EMPTY_FILTERS: LibraryFilters = {
  search: '',
  contentIds: [],
  difficulties: [],
  statuses: [],
}

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)]
}

export function parseFilters(params: URLSearchParams): LibraryFilters {
  return {
    search: params.get('busca') ?? '',
    contentIds: unique(params.getAll('conteudo').filter((value) => value !== '')),
    difficulties: unique(params.getAll('dificuldade').filter(isBandId)),
    statuses: unique(params.getAll('estado').filter(isQuestionStatus)),
  }
}

export function filtersToParams(filters: LibraryFilters): URLSearchParams {
  const params = new URLSearchParams()
  const search = filters.search.trim()
  if (search) params.set('busca', search)
  for (const id of filters.contentIds) params.append('conteudo', id)
  for (const id of filters.difficulties) params.append('dificuldade', id)
  for (const status of filters.statuses) params.append('estado', status)
  return params
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

export function matchesFilters(question: QuestionSummary, filters: LibraryFilters): boolean {
  const search = normalize(filters.search.trim())
  if (search && !normalize(`${question.title} ${question.description}`).includes(search)) {
    return false
  }
  const { contentIds, difficulties, statuses } = filters
  if (contentIds.length > 0 && !contentIds.includes(question.contentId)) return false
  if (
    difficulties.length > 0 &&
    !difficulties.some((id) => overlapsBand(question.difficulty, id))
  ) {
    return false
  }
  if (statuses.length > 0 && !statuses.includes(question.status)) return false
  return true
}

export function hasActiveFilters(filters: LibraryFilters): boolean {
  return (
    filters.search.trim() !== '' ||
    filters.contentIds.length > 0 ||
    filters.difficulties.length > 0 ||
    filters.statuses.length > 0
  )
}

export interface FacetCounts {
  contentIds: Readonly<Record<string, number>>
  difficulties: Readonly<Record<string, number>>
  statuses: Readonly<Record<string, number>>
}

/** A group ignores its own choices, so ticking one status does not zero the others. */
export function facetCounts(
  questions: readonly QuestionSummary[],
  filters: LibraryFilters,
): FacetCounts {
  const counts: {
    contentIds: Record<string, number>
    difficulties: Record<string, number>
    statuses: Record<string, number>
  } = { contentIds: {}, difficulties: {}, statuses: {} }
  const add = (group: Record<string, number>, key: string) => {
    group[key] = (group[key] ?? 0) + 1
  }
  for (const question of questions) {
    if (matchesFilters(question, { ...filters, contentIds: [] })) {
      add(counts.contentIds, question.contentId)
    }
    if (matchesFilters(question, { ...filters, statuses: [] })) {
      add(counts.statuses, question.status)
    }
    if (matchesFilters(question, { ...filters, difficulties: [] })) {
      for (const band of DIFFICULTY_BANDS) {
        if (overlapsBand(question.difficulty, band.id)) add(counts.difficulties, band.id)
      }
    }
  }
  return counts
}
