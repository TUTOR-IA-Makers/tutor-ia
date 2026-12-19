import { screen } from '@testing-library/react'
import { createTestServices, renderRoutes } from '@/test/render'
import { MOCK_STUDENT_ACCOUNT } from '@/services/mock/fixtures'
import { RequireRole } from './RequireRole'

const routes = [
  {
    element: <RequireRole allow="professor" />,
    children: [{ path: '/biblioteca', element: <p>Biblioteca</p> }],
  },
  { path: '/inicio', element: <p>Início do aluno</p> },
]

describe('RequireRole', () => {
  it('deixa o professor na tela de professor', async () => {
    renderRoutes(routes, '/biblioteca')
    expect(await screen.findByText('Biblioteca')).toBeInTheDocument()
  })

  it('leva o aluno para o seu início', async () => {
    const services = createTestServices()
    await services.session.login(MOCK_STUDENT_ACCOUNT)
    const { router } = renderRoutes(routes, '/biblioteca', { services })
    expect(await screen.findByText('Início do aluno')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/inicio')
  })
})
