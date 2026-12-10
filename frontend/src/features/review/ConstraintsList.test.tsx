import { render, screen } from '@testing-library/react'
import { ConstraintsList } from './ConstraintsList'

describe('ConstraintsList', () => {
  it('omite o grupo de permitidas quando está vazio', () => {
    render(
      <ConstraintsList
        structures={{ required: ['for'], allowed: [], forbidden: [] }}
        checks={[]}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Estruturas obrigatórias' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Estruturas proibidas' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Estruturas permitidas' })).toBeNull()
  })

  it('mantém as permitidas de questões antigas', () => {
    render(
      <ConstraintsList
        structures={{ required: ['for'], allowed: ['scanf-printf'], forbidden: [] }}
        checks={[]}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Estruturas permitidas' })).toBeInTheDocument()
  })
})
