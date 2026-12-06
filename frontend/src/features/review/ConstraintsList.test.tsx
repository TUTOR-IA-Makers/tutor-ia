import { render, screen, within } from '@testing-library/react'
import { EMPTY_RULES as EMPTY } from '@/domain'
import { ConstraintsList } from './ConstraintsList'

describe('ConstraintsList', () => {
  it('mostra a proibição por padrão que a solução violou, com as linhas', () => {
    render(
      <ConstraintsList
        structures={{ required: ['for'], allowed: [], forbidden: [] }}
        checks={[
          { structureId: 'for', rule: 'required', satisfied: true, detail: 'Usada na linha 5.' },
          {
            structureId: 'vetor',
            rule: 'forbidden',
            satisfied: false,
            detail: 'Usada na linha 4.',
          },
          { structureId: 'matriz', rule: 'forbidden', satisfied: true, detail: null },
        ]}
      />,
    )
    const forbidden = screen.getByRole('heading', { name: 'Estruturas proibidas' }).parentElement
    if (!forbidden) throw new Error('grupo ausente')
    expect(within(forbidden).queryByText('Nenhuma.')).toBeNull()
    const vetor = within(forbidden).getByText('vetor').closest('li')
    if (!vetor) throw new Error('item ausente')
    expect(within(vetor).getByText(/Violada/)).toBeInTheDocument()
    expect(within(vetor).getByText(/por padrão/)).toBeInTheDocument()
    expect(within(vetor).getByText('Usada na linha 4.')).toBeInTheDocument()
  })

  it('usa o rótulo do catálogo quando há um', () => {
    render(
      <ConstraintsList
        structures={EMPTY}
        checks={[{ structureId: 'funcao', rule: 'forbidden', satisfied: false, detail: null }]}
        labels={{ funcao: 'função' }}
      />,
    )
    expect(screen.getByText('função')).toBeInTheDocument()
    expect(screen.queryByText('funcao')).toBeNull()
  })
})
