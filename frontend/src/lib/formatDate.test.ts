import { formatDate } from './formatDate'

describe('formatDate', () => {
  it('escreve dia, mês e ano no formato brasileiro', () => {
    expect(formatDate('2026-11-24T12:00:00Z')).toBe('24/11/2026')
  })
})
