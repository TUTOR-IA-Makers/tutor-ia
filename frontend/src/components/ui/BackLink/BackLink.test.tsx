import { screen } from '@testing-library/react'
import { renderInRouter } from '@/test/render'
import { BackLink } from './BackLink'

describe('BackLink', () => {
  it('mostra o destino e anuncia a ação de voltar', () => {
    renderInRouter(<BackLink to="/biblioteca">Biblioteca</BackLink>)
    const link = screen.getByRole('link', { name: 'Voltar para Biblioteca' })
    expect(link).toHaveAttribute('href', '/biblioteca')
    expect(screen.getByText('Voltar para')).toHaveClass('visually-hidden')
  })
})
