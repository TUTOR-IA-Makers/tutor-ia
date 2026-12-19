import { toggleExclusive } from './exclusiveRules'

const empty = { required: [], allowed: [], forbidden: [] }

describe('toggleExclusive', () => {
  it('marca e desmarca normalmente', () => {
    const on = toggleExclusive(empty, 'required', 'for')
    expect(on.required).toEqual(['for'])
    expect(toggleExclusive(on, 'required', 'for')).toEqual(empty)
  })

  it('ao marcar obrigatória, tira a mesma das proibidas', () => {
    const next = toggleExclusive({ ...empty, forbidden: ['for', 'while'] }, 'required', 'for')
    expect(next).toEqual({ required: ['for'], allowed: [], forbidden: ['while'] })
  })

  it('ao marcar proibida, tira a mesma das obrigatórias', () => {
    const next = toggleExclusive({ ...empty, required: ['for', 'if-else'] }, 'forbidden', 'for')
    expect(next).toEqual({ required: ['if-else'], allowed: [], forbidden: ['for'] })
  })

  it('também resolve o conflito por cobertura (laços cobre for)', () => {
    const next = toggleExclusive({ ...empty, required: ['for'] }, 'forbidden', 'lacos')
    expect(next).toEqual({ required: [], allowed: [], forbidden: ['lacos'] })
  })
})
