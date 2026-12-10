import type { QuestionStatus, QuestionSummary } from './question'

export type SortKey = 'status' | 'difficulty' | 'code'
export type SortDirection = 'asc' | 'desc'
export type LibraryViewMode = 'cards' | 'list'

export interface LibrarySort {
  key: SortKey
  direction: SortDirection
}

export const SORT_KEYS: readonly SortKey[] = ['status', 'difficulty', 'code']

const INITIAL_DIRECTION: Record<SortKey, SortDirection> = {
  status: 'asc',
  difficulty: 'asc',
  code: 'desc',
}

export const DEFAULT_SORT: LibrarySort = { key: 'status', direction: 'asc' }

const STATUS_ORDER: readonly QuestionStatus[] = [
  'APROVADA',
  'GERADA',
  'GERANDO',
  'FALHOU_VERIFICACAO',
  'REJEITADA',
]

const URL_KEY: Record<SortKey, string> = {
  status: 'status',
  difficulty: 'dificuldade',
  code: 'codigo',
}

function isSortKey(value: unknown): value is SortKey {
  return SORT_KEYS.includes(value as SortKey)
}

function isDirection(value: unknown): value is SortDirection {
  return value === 'asc' || value === 'desc'
}

function codeNumber(question: QuestionSummary): number {
  const digits = /\d+/.exec(question.code)?.[0]
  return digits ? Number(digits) : 0
}

function byNewest(a: QuestionSummary, b: QuestionSummary): number {
  return codeNumber(b) - codeNumber(a)
}

function compare(key: SortKey, a: QuestionSummary, b: QuestionSummary): number {
  if (key === 'status') return STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)
  if (key === 'difficulty') return a.difficulty.min - b.difficulty.min
  return codeNumber(a) - codeNumber(b)
}

/** Ties always fall back to the newest code first, whatever the direction, so
 * the most recent question of a group is the one on top. */
export function sortQuestions(
  questions: readonly QuestionSummary[],
  { key, direction }: LibrarySort,
): QuestionSummary[] {
  const sign = direction === 'asc' ? 1 : -1
  return [...questions].sort((a, b) => sign * compare(key, a, b) || byNewest(a, b))
}

export function nextSort(current: LibrarySort, key: SortKey): LibrarySort {
  if (current.key === key) {
    return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  }
  return { key, direction: INITIAL_DIRECTION[key] }
}

export function parseSort(params: URLSearchParams): LibrarySort {
  const entry = Object.entries(URL_KEY).find(([, value]) => value === params.get('ordem'))
  const key = entry && isSortKey(entry[0]) ? entry[0] : DEFAULT_SORT.key
  const direction = params.get('sentido')
  return { key, direction: isDirection(direction) ? direction : INITIAL_DIRECTION[key] }
}

export function sortToParams({ key, direction }: LibrarySort): URLSearchParams {
  const params = new URLSearchParams()
  if (key !== DEFAULT_SORT.key) params.set('ordem', URL_KEY[key])
  if (direction !== INITIAL_DIRECTION[key]) params.set('sentido', direction)
  return params
}

export function parseView(params: URLSearchParams): LibraryViewMode {
  return params.get('modo') === 'lista' ? 'list' : 'cards'
}

export function viewToParams(view: LibraryViewMode): URLSearchParams {
  const params = new URLSearchParams()
  if (view === 'list') params.set('modo', 'lista')
  return params
}
