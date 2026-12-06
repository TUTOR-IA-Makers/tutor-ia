import { screen, waitFor } from '@testing-library/react'
import { renderRoutes } from '@/test/render'
import { PrintPage } from './PrintPage'

function renderPrint(path: string) {
  return renderRoutes([{ path: '/questoes/imprimir', element: <PrintPage /> }], path)
}

describe('PrintPage', () => {
  it('carrega as questões e abre a impressão uma vez', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    renderPrint('/questoes/imprimir?ids=q-0138,q-0139')
    expect(await screen.findByRole('heading', { name: 'Lista de exercícios' })).toBeVisible()
    // After fonts and images are ready, not on the first render.
    await waitFor(() => {
      expect(print).toHaveBeenCalledOnce()
    })
    expect(document.title).toMatch(/Lista de exercícios/)
    print.mockRestore()
  })

  it('sem questões, explica como chegar aqui', () => {
    renderPrint('/questoes/imprimir')
    expect(screen.getByText('Nenhuma questão para imprimir')).toBeInTheDocument()
  })
})
