import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MOCK_ACCOUNT, MOCK_STUDENT_ACCOUNT } from '@/services/mock/fixtures'
import { createTestServices, renderRoutes } from '@/test/render'
import { ActivityPage } from './ActivityPage'
import { ClassroomPage } from './ClassroomPage'
import { UnitPage } from './UnitPage'

const ROUTES = [
  { path: '/turmas/:id', element: <ClassroomPage /> },
  { path: '/listas/:id', element: <UnitPage /> },
  { path: '/atividades/:id', element: <ActivityPage /> },
  { path: '/envios/:id', element: <p>Envio</p> },
]

async function signedIn(account: { email: string; password: string }) {
  const services = createTestServices()
  await services.session.login(account)
  const [classroom] = await services.classroom.list()
  if (!classroom) throw new Error('the demo class is missing')
  return { services, classroomId: classroom.id }
}

describe('turma organizada em seções', () => {
  // jsdom has no layout, so no scrolling; the page scrolls to a new result.
  beforeEach(() => {
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    })
  })
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('o aluno vê a seção com os materiais e a lista, e entra na lista', async () => {
    const user = userEvent.setup()
    const { services, classroomId } = await signedIn(MOCK_STUDENT_ACCOUNT)
    renderRoutes(ROUTES, `/turmas/${classroomId}`, { services })

    const section = await screen.findByRole('region', { name: /Semana 1/ })
    expect(within(section).getByText('Slides — Aula 1')).toBeInTheDocument()
    expect(within(section).getByText('Como enviar suas respostas')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Criar seção' })).toBeNull()

    await user.click(within(section).getByRole('link', { name: /Lista 1/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Lista 1' })).toBeInTheDocument()
    expect(screen.getByText(/Semana 1/)).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Questões respondidas' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    )
    expect(screen.getByText('Questão 1')).toBeInTheDocument()
    expect(screen.queryByText('Slides — Aula 1')).toBeNull()
  })

  it('o aluno resolve a questão e vê o envio na fila', async () => {
    const user = userEvent.setup()
    const { services, classroomId } = await signedIn(MOCK_STUDENT_ACCOUNT)
    const detail = await services.classroom.get(classroomId)
    const list = detail.sections[0]?.items.find((item) => item.kind === 'lista')
    const question = list?.kind === 'lista' ? list.unit.questions[0] : undefined
    if (!question) throw new Error('the demo question is missing')
    renderRoutes(ROUTES, `/atividades/${question.id}`, { services })

    const nav = await screen.findByRole('navigation', { name: 'Questões da lista' })
    expect(within(nav).getByRole('link', { name: /Questão 1/ })).toBeInTheDocument()
    expect(screen.getByText('Não respondida')).toBeInTheDocument()

    await user.type(screen.getByLabelText(/Resposta/), 'int main(void) {{ puts("1"); }')
    await user.click(screen.getByRole('button', { name: /Verificar/ }))

    expect(
      await screen.findByRole('heading', { name: 'Resultado da última verificação' }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText(/Envios anteriores \(1\)/)).toBeInTheDocument()
    })
  })

  it('a professora cria uma seção, põe um link nela e abre uma lista nova', async () => {
    const user = userEvent.setup()
    const { services, classroomId } = await signedIn(MOCK_ACCOUNT)
    renderRoutes(ROUTES, `/turmas/${classroomId}`, { services })

    await user.click(await screen.findByRole('button', { name: 'Criar seção' }))
    expect(await screen.findByText(/Dê um nome à seção/)).toBeInTheDocument()
    await user.type(screen.getByLabelText(/Nome da seção/), 'Semana 3 — Funções')
    await user.click(screen.getByRole('button', { name: 'Criar seção' }))

    const section = await screen.findByRole('region', { name: /Semana 3 — Funções/ })
    expect(within(section).getByText(/Seção vazia/)).toBeInTheDocument()

    await user.click(within(section).getByText('Adicionar material'))
    await user.click(within(section).getByRole('button', { name: /Link/ }))
    await user.type(within(section).getByLabelText(/Título/), 'Vídeo da aula')
    await user.type(within(section).getByLabelText(/Endereço/), 'ftp://x')
    await user.click(within(section).getByRole('button', { name: 'Adicionar material' }))
    expect(await within(section).findByRole('alert')).toHaveTextContent(/http/)
    await user.clear(within(section).getByLabelText(/Endereço/))
    await user.type(within(section).getByLabelText(/Endereço/), 'https://example.edu/v')
    await user.click(within(section).getByRole('button', { name: 'Adicionar material' }))
    expect(await within(section).findByText('Vídeo da aula')).toBeInTheDocument()

    await user.click(within(section).getByRole('button', { name: 'Remover Vídeo da aula' }))
    await user.click(
      within(section).getByRole('button', { name: 'Confirmar remoção de Vídeo da aula' }),
    )
    await waitFor(() => {
      expect(within(section).queryByText('Vídeo da aula')).toBeNull()
    })

    await user.click(within(section).getByText('Nova lista de questões'))
    await user.type(within(section).getByLabelText(/Nome da lista/), 'Lista 3')
    await user.click(within(section).getByRole('button', { name: 'Criar lista' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Lista 3' })).toBeInTheDocument()
    expect(screen.getByText('Lista vazia')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Adicionar à lista' })).toBeInTheDocument()
  })

  it('a professora recusa um arquivo de tipo não aceito antes de enviar', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const { services, classroomId } = await signedIn(MOCK_ACCOUNT)
    renderRoutes(ROUTES, `/turmas/${classroomId}`, { services })

    const section = await screen.findByRole('region', { name: /Semana 2/ })
    await user.click(within(section).getByText('Adicionar material'))
    await user.click(within(section).getByRole('button', { name: 'Enviar arquivo' }))
    expect(await within(section).findByRole('alert')).toHaveTextContent('Escolha um arquivo.')

    const input = within(section).getByLabelText(/Arquivo/, { selector: 'input' })
    await user.upload(input, new File(['<html>'], 'pagina.html', { type: 'text/html' }))
    await user.click(within(section).getByRole('button', { name: 'Enviar arquivo' }))
    expect(within(section).getByRole('alert')).toBeInTheDocument()

    await user.upload(input, new File(['%PDF-1.4'], 'aula.pdf', { type: 'application/pdf' }))
    await user.click(within(section).getByRole('button', { name: 'Enviar arquivo' }))
    expect(await within(section).findByText('aula.pdf')).toBeInTheDocument()
  })

  it('a professora vê as notas da turma na questão', async () => {
    const { services, classroomId } = await signedIn(MOCK_ACCOUNT)
    const detail = await services.classroom.get(classroomId)
    const list = detail.sections[0]?.items.find((item) => item.kind === 'lista')
    const question = list?.kind === 'lista' ? list.unit.questions[0] : undefined
    if (!question) throw new Error('the demo question is missing')
    renderRoutes(ROUTES, `/atividades/${question.id}`, { services })

    expect(await screen.findByRole('heading', { name: 'Notas da turma' })).toBeInTheDocument()
    expect(screen.getByText('Bia Souza')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Resposta/)).toBeNull()
  })
})
