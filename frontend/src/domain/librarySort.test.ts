import {
  DEFAULT_SORT,
  nextSort,
  parseSort,
  parseView,
  sortQuestions,
  sortToParams,
  viewToParams,
} from './librarySort'
import type { QuestionStatus, QuestionSummary } from './question'

function make(code: number, status: QuestionStatus, min = 1000): QuestionSummary {
  return {
    id: `q-${String(code)}`,
    code: `#${String(code).padStart(4, '0')}`,
    title: `Questão ${String(code)}`,
    description: '',
    contentId: 'vetores',
    difficulty: { min, max: min + 200 },
    status,
    testCaseCount: 5,
    createdAt: new Date(Date.UTC(2026, 10, code)).toISOString(),
  }
}

const sample = [
  make(1, 'REJEITADA', 800),
  make(2, 'GERANDO', 2000),
  make(3, 'APROVADA', 1500),
  make(4, 'FALHOU_VERIFICACAO', 1000),
  make(5, 'GERADA', 600),
  make(6, 'APROVADA', 1500),
]

const codes = (list: readonly QuestionSummary[]) => list.map(({ code }) => code)

describe('sortQuestions', () => {
  it('ordena por status (aprovada, aguardando, gerando, falhou, rejeitada) e desempata pela mais recente', () => {
    expect(codes(sortQuestions(sample, DEFAULT_SORT))).toEqual([
      '#0006',
      '#0003',
      '#0005',
      '#0002',
      '#0004',
      '#0001',
    ])
  })

  it('inverte o status mantendo o desempate pela mais recente', () => {
    expect(codes(sortQuestions(sample, { key: 'status', direction: 'desc' }))).toEqual([
      '#0001',
      '#0004',
      '#0002',
      '#0005',
      '#0006',
      '#0003',
    ])
  })

  it('ordena por dificuldade mínima, do mais fácil ao mais difícil', () => {
    expect(codes(sortQuestions(sample, { key: 'difficulty', direction: 'asc' }))).toEqual([
      '#0005',
      '#0001',
      '#0004',
      '#0006',
      '#0003',
      '#0002',
    ])
    expect(codes(sortQuestions(sample, { key: 'difficulty', direction: 'desc' }))[0]).toBe('#0002')
  })

  it('ordena pela data de criação, mais recente primeiro por padrão', () => {
    expect(codes(sortQuestions(sample, { key: 'date', direction: 'desc' }))).toEqual([
      '#0006',
      '#0005',
      '#0004',
      '#0003',
      '#0002',
      '#0001',
    ])
    expect(codes(sortQuestions(sample, { key: 'date', direction: 'asc' }))[0]).toBe('#0001')
  })

  it('usa a data, não o código, que no servidor é o id da execução', () => {
    const older = { ...make(9, 'GERADA'), createdAt: '2026-11-01T08:00:00Z' }
    const newer = { ...make(1, 'GERADA'), createdAt: '2026-11-01T09:00:00Z' }
    expect(codes(sortQuestions([older, newer], { key: 'date', direction: 'desc' }))).toEqual([
      '#0001',
      '#0009',
    ])
  })

  it('não altera a lista original', () => {
    const before = codes(sample)
    sortQuestions(sample, { key: 'date', direction: 'asc' })
    expect(codes(sample)).toEqual(before)
  })
})

describe('nextSort', () => {
  it('ativa um critério novo na direção inicial dele', () => {
    expect(nextSort(DEFAULT_SORT, 'date')).toEqual({ key: 'date', direction: 'desc' })
    expect(nextSort({ key: 'date', direction: 'desc' }, 'difficulty')).toEqual({
      key: 'difficulty',
      direction: 'asc',
    })
  })

  it('inverte a direção ao clicar no critério ativo', () => {
    expect(nextSort(DEFAULT_SORT, 'status')).toEqual({ key: 'status', direction: 'desc' })
    expect(nextSort({ key: 'status', direction: 'desc' }, 'status')).toEqual(DEFAULT_SORT)
  })
})

describe('ordenação e modo na URL', () => {
  it('não escreve nada quando é o padrão', () => {
    expect(sortToParams(DEFAULT_SORT).toString()).toBe('')
    expect(viewToParams('cards').toString()).toBe('')
  })

  it('escreve só o que foge do padrão e faz ida e volta', () => {
    const date = sortToParams({ key: 'date', direction: 'desc' })
    expect(date.toString()).toBe('ordem=data')
    expect(parseSort(date)).toEqual({ key: 'date', direction: 'desc' })
    const reversed = sortToParams({ key: 'difficulty', direction: 'desc' })
    expect(reversed.toString()).toBe('ordem=dificuldade&sentido=desc')
    expect(parseSort(reversed)).toEqual({ key: 'difficulty', direction: 'desc' })
    expect(sortToParams({ key: 'status', direction: 'desc' }).toString()).toBe('sentido=desc')
  })

  it('descarta valores inválidos', () => {
    expect(parseSort(new URLSearchParams('ordem=cor&sentido=lado'))).toEqual(DEFAULT_SORT)
    expect(parseView(new URLSearchParams('modo=lista'))).toBe('list')
    expect(parseView(new URLSearchParams('modo=x'))).toBe('cards')
    expect(viewToParams('list').toString()).toBe('modo=lista')
  })
})
