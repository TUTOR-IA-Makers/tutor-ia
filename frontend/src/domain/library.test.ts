import {
  EMPTY_FILTERS,
  facetCounts,
  filtersToParams,
  hasActiveFilters,
  matchesFilters,
  parseFilters,
} from './library'
import type { QuestionSummary } from './question'

const question: QuestionSummary = {
  id: 'q-1',
  code: '#0001',
  title: 'Ano bissexto',
  description: 'Calendário gregoriano',
  contentId: 'condicionais',
  difficulty: { min: 1200, max: 1400 },
  status: 'GERADA',
  testCaseCount: 6,
  createdAt: '2026-11-24T12:00:00Z',
}

describe('library filters', () => {
  it('lê filtros da URL, aceita valores repetidos e descarta inválidos', () => {
    const params = new URLSearchParams(
      'busca=ano&conteudo=vetores&conteudo=funcoes&dificuldade=N2&dificuldade=facil&estado=GERADA&estado=GERADA',
    )
    expect(parseFilters(params)).toEqual({
      search: 'ano',
      contentIds: ['vetores', 'funcoes'],
      difficulties: ['facil'],
      statuses: ['GERADA'],
    })
  })

  it('escreve só os filtros preenchidos, um parâmetro por valor', () => {
    const params = filtersToParams({
      ...EMPTY_FILTERS,
      search: ' ano ',
      difficulties: ['facil', 'medio'],
    })
    expect(params.toString()).toBe('busca=ano&dificuldade=facil&dificuldade=medio')
  })

  it('faz ida e volta pela URL', () => {
    const filters = {
      search: 'vetor',
      contentIds: ['vetores', 'matrizes'],
      difficulties: ['facil'],
      statuses: ['APROVADA', 'GERADA'],
    } as const
    expect(parseFilters(filtersToParams(filters))).toEqual(filters)
  })

  it('busca sem diferenciar acentos e maiúsculas', () => {
    expect(matchesFilters(question, { ...EMPTY_FILTERS, search: 'CALENDARIO' })).toBe(true)
    expect(matchesFilters(question, { ...EMPTY_FILTERS, search: 'vetor' })).toBe(false)
  })

  it('combina conteúdo, dificuldade e estado', () => {
    expect(matchesFilters(question, { ...EMPTY_FILTERS, contentIds: ['vetores'] })).toBe(false)
    expect(matchesFilters(question, { ...EMPTY_FILTERS, difficulties: ['facil'] })).toBe(true)
    expect(matchesFilters(question, { ...EMPTY_FILTERS, difficulties: ['muito-dificil'] })).toBe(
      false,
    )
    expect(matchesFilters(question, { ...EMPTY_FILTERS, statuses: ['APROVADA'] })).toBe(false)
    expect(matchesFilters(question, EMPTY_FILTERS)).toBe(true)
  })

  it('aceita qualquer valor marcado dentro de um mesmo filtro', () => {
    const several = { ...EMPTY_FILTERS, contentIds: ['vetores', 'condicionais'] }
    expect(matchesFilters(question, several)).toBe(true)
    expect(matchesFilters(question, { ...several, statuses: ['APROVADA', 'GERADA'] })).toBe(true)
    expect(matchesFilters(question, { ...several, statuses: ['APROVADA', 'REJEITADA'] })).toBe(
      false,
    )
  })

  it('sabe se há filtro ativo', () => {
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false)
    expect(hasActiveFilters({ ...EMPTY_FILTERS, search: '  ' })).toBe(false)
    expect(hasActiveFilters({ ...EMPTY_FILTERS, statuses: ['GERADA'] })).toBe(true)
  })
})

describe('facetCounts', () => {
  const approved: QuestionSummary = {
    ...question,
    id: 'q-2',
    status: 'APROVADA',
    contentId: 'vetores',
    difficulty: { min: 1500, max: 1500 },
  }
  const all = [question, approved]

  it('conta cada opção sobre a lista inteira sem filtros', () => {
    const counts = facetCounts(all, EMPTY_FILTERS)
    expect(counts.statuses).toEqual({ GERADA: 1, APROVADA: 1 })
    expect(counts.contentIds).toEqual({ condicionais: 1, vetores: 1 })
    expect(counts.difficulties).toMatchObject({ facil: 1, medio: 2 })
  })

  it('um grupo ignora a própria escolha e respeita os demais', () => {
    const counts = facetCounts(all, {
      ...EMPTY_FILTERS,
      statuses: ['APROVADA'],
      contentIds: ['vetores'],
    })
    expect(counts.statuses).toEqual({ APROVADA: 1 })
    expect(counts.contentIds).toEqual({ vetores: 1 })
  })
})
