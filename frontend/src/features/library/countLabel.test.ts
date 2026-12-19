import { countLabel } from './countLabel'

describe('countLabel', () => {
  it('mostra só o total quando nada está oculto', () => {
    expect(countLabel(12, 12)).toBe('12 questões')
    expect(countLabel(1, 1)).toBe('1 questão')
    expect(countLabel(0, 0)).toBe('0 questões')
  })

  it('mostra quantas passam pelos filtros', () => {
    expect(countLabel(5, 12)).toBe('5 de 12 questões')
    expect(countLabel(1, 12)).toBe('1 de 12 questões')
  })
})
