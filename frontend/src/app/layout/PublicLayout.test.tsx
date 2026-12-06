import { screen, within } from '@testing-library/react'
import { ACCESS_URL, DOCS_URL } from '@/features/landing'
import { renderRoutes } from '@/test/render'
import { PublicLayout } from './PublicLayout'

function renderLayout() {
  return renderRoutes([
    { element: <PublicLayout />, children: [{ path: '/', element: <p>Conteúdo</p> }] },
  ])
}

describe('PublicLayout', () => {
  it('leva à documentação e ao pedido de acesso no cabeçalho e no rodapé', () => {
    renderLayout()
    for (const region of [screen.getByRole('banner'), screen.getByRole('contentinfo')]) {
      expect(within(region).getByRole('link', { name: 'Documentação' })).toHaveAttribute(
        'href',
        DOCS_URL,
      )
      expect(within(region).getByRole('link', { name: /Pedir acesso/ })).toHaveAttribute(
        'href',
        ACCESS_URL,
      )
    }
  })

  it('assina com a marca e a frase no rodapé', () => {
    renderLayout()
    const footer = screen.getByRole('contentinfo')
    expect(within(footer).getByText('Milani')).toBeInTheDocument()
    expect(within(footer).getByText('Tecnologia para quem ensina')).toBeInTheDocument()
  })
})
