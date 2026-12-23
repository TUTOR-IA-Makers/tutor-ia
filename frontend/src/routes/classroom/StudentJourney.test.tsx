import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderRoutes } from '@/test/render'
import {
  classroomWithoutLists,
  referenceClassroom,
  studentServices,
  summaryOf,
} from '@/test/journeyScenario'
import type { ClassroomDetail } from '@/domain'
import { ActivityPage } from './ActivityPage'
import { ClassroomPage } from './ClassroomPage'
import { ClassroomsPage } from './ClassroomsPage'
import { StudentHomePage } from './StudentHomePage'
import { UnitPage } from './UnitPage'

const ROUTES = [
  { path: '/inicio', element: <StudentHomePage /> },
  { path: '/turmas', element: <ClassroomsPage /> },
  { path: '/turmas/:id', element: <ClassroomPage /> },
  { path: '/listas/:id', element: <UnitPage /> },
  { path: '/atividades/:id', element: <ActivityPage /> },
]

async function renderAt(path: string, classrooms: () => ClassroomDetail[]) {
  const { services } = await studentServices(classrooms)
  return renderRoutes(ROUTES, path, { services })
}

describe('área do aluno', () => {
  it('abre a próxima questão em um clique a partir do início', async () => {
    const user = userEvent.setup()
    const { router } = await renderAt('/inicio', () => [referenceClassroom()])

    expect(await screen.findByRole('heading', { level: 1, name: 'Olá, Bia.' })).toBeInTheDocument()
    const resume = screen.getByRole('region', { name: 'Contagem de elementos em matriz' })
    expect(within(resume).getByText('Continue de onde parou')).toBeInTheDocument()
    expect(
      within(resume).getByText('Semana 5 · Vetores e funções · Questão 3 de 3'),
    ).toBeInTheDocument()

    await user.click(within(resume).getByRole('link', { name: 'Continuar questão' }))
    expect(router.state.location.pathname).toBe('/atividades/q3')
  })

  it('mostra a turma com o progresso e leva à visão semanal', async () => {
    const user = userEvent.setup()
    const { router } = await renderAt('/inicio', () => [referenceClassroom()])

    const card = (await screen.findByRole('heading', { name: 'Algoritmos e Programação' })).closest(
      'li',
    )
    if (!card) throw new Error('the class card is missing')
    expect(within(card).getByText('2 de 5')).toBeInTheDocument()
    expect(within(card).getByText('2 listas · 3 materiais')).toBeInTheDocument()
    const conquistas = screen.getByRole('region', { name: 'Suas conquistas' })
    expect(
      within(conquistas).getByText('Você enviou sua primeira solução em C.'),
    ).toBeInTheDocument()

    await user.click(within(card).getByRole('link', { name: /Abrir turma/ }))
    expect(router.state.location.pathname).toBe('/turmas/turma-apc')
    const week = await screen.findByRole('region', { name: 'Semana 5 — Vetores e funções' })
    expect(
      within(week).getByText('3 questões · 2 de 3 respondidas · média 5,0'),
    ).toBeInTheDocument()
    expect(within(week).getByText('Em andamento')).toBeInTheDocument()

    await user.click(within(week).getByText('Materiais da semana (3)'))
    expect(within(week).getByRole('link', { name: /Slides — Aula 5/ })).toHaveAttribute(
      'href',
      'https://example.edu/slides',
    )
    expect(within(week).getByText('Como responder as questões')).toBeInTheDocument()

    const percurso = screen.getByRole('region', { name: 'Seu percurso' })
    expect(within(percurso).getByText('Falta responder 1 questão')).toBeInTheDocument()
    expect(within(percurso).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2')

    await user.click(within(week).getByRole('link', { name: /Continuar lista/ }))
    expect(router.state.location.pathname).toBe('/listas/lista-1')
  })

  it('no primeiro acesso, destaca a entrada com código e mostra o erro junto ao campo', async () => {
    const user = userEvent.setup()
    await renderAt('/inicio', () => [])

    const welcome = await screen.findByRole('region', { name: 'Entre na sua turma' })
    expect(within(welcome).getByText(/O professor fornece um código/)).toBeInTheDocument()
    const opener = within(welcome).getByRole('button', { name: 'Entrar com código' })
    await user.click(opener)

    const dialog = await screen.findByRole('dialog', { name: 'Entrar em uma turma' })
    expect(dialog).toHaveAccessibleDescription(
      'Digite o código de 6 caracteres que o professor compartilhou.',
    )
    const field = within(dialog).getByLabelText(/Código da turma/)
    await user.type(field, 'ZZZ999')
    await user.click(within(dialog).getByRole('button', { name: 'Entrar na turma' }))
    await waitFor(() => {
      expect(field).toHaveAttribute('aria-invalid', 'true')
    })
    expect(field).toHaveValue('ZZZ999')

    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    expect(opener).toHaveFocus()
  })

  it('turma sem lista aguarda a primeira lista e mantém os materiais', async () => {
    await renderAt('/turmas/turma-nova', () => [classroomWithoutLists()])

    expect(
      await screen.findByRole('region', { name: 'Aguardando a primeira lista' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Materiais da semana (1)')).toBeInTheDocument()
    expect(screen.getByText('Aguardando a primeira lista desta semana.')).toBeInTheDocument()
  })

  it('com tudo respondido, oferece rever as questões', async () => {
    await renderAt('/inicio', () => [referenceClassroom({ allSent: true })])

    const resume = await screen.findByRole('region', { name: 'Cálculo da média de notas' })
    expect(within(resume).getByText('Tudo respondido')).toBeInTheDocument()
    expect(within(resume).getByRole('link', { name: 'Rever questões' })).toHaveAttribute(
      'href',
      '/listas/lista-1',
    )
  })

  it('com várias turmas, identifica a turma no painel e lista as duas', async () => {
    await renderAt('/inicio', () => [
      { ...classroomWithoutLists(), ...summaryOf('turma-nova', 'Laboratório de Programação') },
      referenceClassroom(),
    ])

    expect(
      await screen.findByText(
        'Algoritmos e Programação · Semana 5 · Vetores e funções · Questão 3 de 3',
      ),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Abrir turma/ })).toHaveLength(2)
  })

  it('a página Minhas turmas mostra os cartões e a entrada com código', async () => {
    await renderAt('/turmas', () => [referenceClassroom()])

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Minhas turmas' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('2 de 5')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Entrar com código' })).toBeInTheDocument()
  })

  it('explora o exemplo: dica no erro, conquista uma vez no acerto, nota intacta', async () => {
    const user = userEvent.setup()
    const { services, practiced } = await studentServices(() => [referenceClassroom()])
    const { router } = renderRoutes(ROUTES, '/atividades/q3', { services })

    await user.click(await screen.findByText('Explore o exemplo'))
    expect(
      screen.getByText(/não muda sua nota, seus envios nem as questões respondidas/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: /matriz 3 por 3: 2 4 2; 1 2 7; 9 6 2/ }),
    ).toBeInTheDocument()

    const answer = screen.getByLabelText(/Saída que você espera/)
    await user.type(answer, '3')
    await user.click(screen.getByRole('button', { name: 'Conferir resposta' }))
    expect(
      await screen.findByText(/Dica: percorra uma linha por vez e mantenha um contador/),
    ).toBeInTheDocument()

    await user.clear(answer)
    await user.type(answer, '4')
    await user.click(screen.getByRole('button', { name: 'Conferir resposta' }))
    expect(
      await screen.findByText(/Conquista desbloqueada: Leitura de matrizes/),
    ).toBeInTheDocument()
    expect(practiced()).toBe(true)
    expect(screen.getByLabelText(/Resposta/, { selector: 'textarea' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Conferir resposta' }))
    expect(await screen.findByText('Isso mesmo: a saída é 4.')).toBeInTheDocument()
    expect(screen.queryByText(/Conquista desbloqueada/)).toBeNull()

    void router.navigate('/inicio')
    const conquistas = await screen.findByRole('region', { name: 'Suas conquistas' })
    expect(
      await within(conquistas).findByText('Você acertou a saída de um exemplo com matriz.'),
    ).toBeInTheDocument()
    expect(screen.getByText('2 de 5')).toBeInTheDocument()
  })
})
