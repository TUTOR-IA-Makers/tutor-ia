import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Question } from '@/domain'
import { HttpError } from '@/lib/http'
import { seedQuestions } from '@/services/mock'
import { blockingViolations } from '@/test/axe'
import { renderRoutes } from '@/test/render'
import { withQuestions } from '@/test/services'
import { ReviewView } from './ReviewView'

function seed(id: string): Question {
  const question = seedQuestions().find((item) => item.id === id)
  if (!question) throw new Error(`fixture ${id} ausente`)
  return question
}

function at<T>(items: readonly T[], index: number): T {
  const item = items[index]
  if (item === undefined) throw new Error(`item ${String(index)} ausente`)
  return item
}

function renderReview(question: Question, path = '/questoes/x', services = withQuestions({})) {
  return renderRoutes(
    [{ path: '/questoes/:id', element: <ReviewView question={question} /> }],
    path,
    { services },
  )
}

describe('ReviewView', () => {
  it('mostra a trilha no cabeçalho, sem voltar nem status ao lado do título', () => {
    renderReview(seed('q-0142'))
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading).toHaveTextContent(/^Ano bissexto$/)
    expect(heading.parentElement).not.toHaveTextContent('Aguardando revisão')
    const trail = screen.getByRole('navigation', { name: 'Trilha' })
    expect(within(trail).getByRole('link', { name: 'Biblioteca' })).toHaveAttribute(
      'href',
      '/biblioteca',
    )
    expect(within(trail).getByRole('link', { name: 'Condicionais' })).toHaveAttribute(
      'href',
      '/biblioteca?conteudo=condicionais',
    )
    expect(within(trail).getByText('Ano bissexto')).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('link', { name: /Voltar/ })).toBeNull()
  })

  it('abre na aba de enunciado e solução, com código em bloco preto e terminal', () => {
    renderReview(seed('q-0142'))
    expect(screen.getByRole('tab', { name: 'Enunciado e solução' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    const panel = screen.getByRole('tabpanel')
    expect(within(panel).getByRole('heading', { name: 'Descrição' })).toBeInTheDocument()
    expect(within(panel).getByText(/divisível por 400/)).toBeInTheDocument()
    expect(within(panel).getByRole('heading', { name: 'Entrada' })).toBeInTheDocument()
    expect(within(panel).getByRole('heading', { name: 'Saída' })).toBeInTheDocument()
    expect(within(panel).getByRole('heading', { name: 'Solução em C' })).toBeInTheDocument()
    expect(within(panel).getByLabelText('Código da solução em C')).toBeInTheDocument()
    expect(
      within(panel).getByText('// Divisivel por 400, ou por 4 sem ser por 100'),
    ).toHaveAttribute('data-token', 'comment')
    expect(
      within(panel).getByText('Compilação bem-sucedida, sem advertências.'),
    ).toBeInTheDocument()
    expect(within(panel).getByText(/^6 de 6 casos passaram$/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Executar casos/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Restaurar/ })).toBeNull()
  })

  it('mostra as entradas e saídas em linhas numeradas e destaca a linha par no outro bloco', async () => {
    const user = userEvent.setup()
    renderReview(seed('q-0142'))
    const panel = screen.getByRole('tabpanel')
    const inputs = within(within(panel).getByRole('list', { name: 'Entrada' })).getAllByRole(
      'listitem',
    )
    const outputs = within(within(panel).getByRole('list', { name: 'Saída' })).getAllByRole(
      'listitem',
    )
    expect(inputs).toHaveLength(2)
    expect(outputs).toHaveLength(2)
    expect(inputs[0]).toHaveTextContent(/^1/)
    expect(inputs[1]).toHaveTextContent(/^2/)
    expect(outputs[1]).not.toHaveAttribute('data-highlighted')
    await user.hover(at(inputs, 1))
    expect(inputs[1]).toHaveAttribute('data-highlighted', 'true')
    expect(outputs[1]).toHaveAttribute('data-highlighted', 'true')
    expect(outputs[0]).not.toHaveAttribute('data-highlighted')
    await user.unhover(at(inputs, 1))
    expect(outputs[1]).not.toHaveAttribute('data-highlighted')
    await user.hover(at(outputs, 0))
    expect(inputs[0]).toHaveAttribute('data-highlighted', 'true')
  })

  it('mostra na lateral o estado, os dados e as ações da revisão', () => {
    renderReview(seed('q-0142'))
    const side = screen.getByRole('complementary', { name: 'Revisão pedagógica' })
    expect(within(side).getByRole('img', { name: 'Aguardando revisão' })).toBeInTheDocument()
    expect(within(side).queryByRole('heading')).toBeNull()
    const terms = within(side)
      .getAllByRole('term')
      .map((term) => term.textContent)
    expect(terms).toEqual(['Conteúdo', 'Dificuldade', 'Rating', 'Casos de teste', 'Código'])
    expect(within(side).getByText('Condicionais')).toBeInTheDocument()
    expect(within(side).getByText('#0142')).toBeInTheDocument()
    const actions = within(side)
      .getAllByRole('button')
      .map((button) => button.textContent)
    expect(actions).toEqual(['Aprovar e salvar', 'Solicitar regeneração', 'Rejeitar'])
  })

  it('tem só duas abas e mostra as restrições na aba de casos de teste', async () => {
    const user = userEvent.setup()
    const { router } = renderReview(seed('q-0142'))
    expect(screen.getAllByRole('tab')).toHaveLength(2)
    await user.click(screen.getByRole('tab', { name: /Casos de teste/ }))
    expect(router.state.location.search).toBe('?aba=testes')
    const panel = screen.getByRole('tabpanel')
    const table = within(panel).getByRole('table')
    expect(within(table).getAllByRole('row')).toHaveLength(7)
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['#', 'Entrada', 'Saída esperada', 'Resultado'])
    expect(
      within(table).getByRole('img', { name: 'Vem da execução da solução' }),
    ).toBeInTheDocument()
    expect(within(table).getAllByRole('img', { name: 'Passou' })).toHaveLength(6)
    expect(within(panel).queryByText(/Tempo|ms$/)).toBeNull()
    expect(within(panel).queryByRole('button')).toBeNull()
    expect(
      within(panel).getByRole('heading', { name: 'Restrições e estruturas em C' }),
    ).toBeInTheDocument()
    expect(within(panel).getByText('laços de repetição')).toBeInTheDocument()
  })

  it('esconde a verificação de estruturas quando a questão não tem regras', async () => {
    const user = userEvent.setup()
    const question = {
      ...seed('q-0142'),
      structures: { required: [], allowed: [], forbidden: [] },
      constraints: [],
    }
    renderReview(question)
    const tab = screen.getByRole('tab', { name: /Casos de teste/ })
    await user.click(tab)
    const panel = screen.getByRole('tabpanel')
    expect(within(panel).getByRole('table')).toBeInTheDocument()
    expect(within(panel).queryByRole('heading', { name: /Restrições/ })).toBeNull()
  })

  it('abre direto na aba indicada pelo endereço', () => {
    renderReview(seed('q-0141'), '/questoes/x?aba=testes')
    expect(screen.getByRole('tab', { name: /Casos de teste/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getAllByText('Violada')).toHaveLength(2)
    expect(screen.getByText('A solução usa um laço for na linha 8.')).toBeInTheDocument()
  })

  it('aprova a questão e atualiza o estado', async () => {
    const user = userEvent.setup()
    const { services } = renderReview(seed('q-0142'))
    const approve = vi.spyOn(services.questions, 'approve')
    expect(screen.getByText('Aguardando revisão')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Aprovar e salvar' }))
    expect(approve).toHaveBeenCalledWith('q-0142')
    expect(await screen.findByText('Questão aprovada')).toBeInTheDocument()
  })

  it('pede confirmação antes de rejeitar', async () => {
    const user = userEvent.setup()
    const { services } = renderReview(seed('q-0142'))
    const reject = vi.spyOn(services.questions, 'reject')
    await user.click(screen.getByRole('button', { name: 'Rejeitar' }))
    const dialog = screen.getByRole('dialog', { name: 'Rejeitar questão?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(reject).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Rejeitar' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Rejeitar questão' }),
    )
    await waitFor(() => {
      expect(reject).toHaveBeenCalledWith('q-0142')
    })
    expect(await screen.findByText('Questão rejeitada')).toBeInTheDocument()
  })

  it('mostra em qual etapa falhou, a causa e o que fazer, e oferece gerar de novo', async () => {
    const user = userEvent.setup()
    const { services, router } = renderReview(seed('q-0141'))
    const regenerate = vi.spyOn(services.questions, 'regenerate')
    expect(screen.getByText('Buscando a etapa em que a geração parou')).toHaveAttribute(
      'role',
      'status',
    )
    expect(await screen.findByText('4 de 5: Compilar e testar')).toBeInTheDocument()
    expect(screen.queryByText('A questão falhou na verificação')).toBeNull()
    expect(screen.getByText(/usou repetição/)).toBeInTheDocument()
    expect(screen.getByText(/revise as regras de estruturas/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aprovar e salvar' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Gerar de novo' }))
    expect(regenerate).toHaveBeenCalledWith('q-0141')
    expect(await screen.findByText('Gerando a questão de novo')).toBeInTheDocument()
    const created = (await regenerate.mock.results[0]?.value) as { id: string }
    expect(router.state.location.pathname).toBe(`/questoes/${created.id}`)
    expect(created.id).not.toBe('q-0141')
  })

  it('sem a etapa da falha, ainda avisa que a questão falhou', async () => {
    const generation = vi.fn().mockRejectedValue(new HttpError(500, ''))
    renderReview(seed('q-0141'), '/questoes/x', withQuestions({ generation }))
    expect(await screen.findByText('A questão falhou na verificação')).toBeInTheDocument()
    expect(screen.getByText(/usou repetição/)).toBeInTheDocument()
  })

  it('questão aprovada leva à exportação e não oferece aprovar de novo', () => {
    renderReview(seed('q-0138'))
    expect(screen.getByRole('link', { name: 'Exportar na biblioteca' })).toHaveAttribute(
      'href',
      '/biblioteca?estado=APROVADA',
    )
    expect(screen.queryByRole('button', { name: 'Rejeitar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Aprovar e salvar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Solicitar regeneração' })).toBeNull()
  })

  it('preenche entrada e saída com os dois primeiros casos de teste, também na edição', async () => {
    const user = userEvent.setup()
    const question = seed('q-0142')
    const [first, second] = question.testCases
    if (!first || !second) throw new Error('fixture q-0142 precisa de dois casos')
    const input = `${first.input}\n\n${second.input}`
    const output = `${first.expectedOutput}\n\n${second.expectedOutput}`
    renderReview(question)
    const panel = screen.getByRole('tabpanel')
    expect(within(panel).queryByText(/Exemplos? de execução/)).toBeNull()
    const inputs = within(within(panel).getByRole('list', { name: 'Entrada' })).getAllByRole(
      'listitem',
    )
    const outputs = within(within(panel).getByRole('list', { name: 'Saída' })).getAllByRole(
      'listitem',
    )
    expect(inputs[0]).toHaveTextContent(first.input)
    expect(inputs[1]).toHaveTextContent(second.input)
    expect(outputs[0]).toHaveTextContent(first.expectedOutput)
    expect(outputs[1]).toHaveTextContent(second.expectedOutput)
    await user.click(screen.getByRole('button', { name: 'Editar' }))
    expect(screen.getByRole('textbox', { name: 'Entrada' })).toHaveValue(input)
    expect(screen.getByRole('textbox', { name: 'Saída' })).toHaveValue(output)
  })

  it('edita o enunciado e salva', async () => {
    const user = userEvent.setup()
    const { services } = renderReview(seed('q-0142'))
    const update = vi.spyOn(services.questions, 'updateStatement')
    await user.click(screen.getByRole('button', { name: 'Editar' }))
    const text = screen.getByRole('textbox', { name: /Texto do enunciado/ })
    await user.clear(text)
    await user.type(text, 'Novo enunciado')
    await user.click(screen.getByRole('button', { name: 'Salvar enunciado' }))
    expect(update).toHaveBeenCalledWith(
      'q-0142',
      expect.objectContaining({ text: 'Novo enunciado' }),
    )
    expect(await screen.findByText('Enunciado salvo')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('mantém o texto editado quando o salvamento falha', async () => {
    const user = userEvent.setup()
    const services = withQuestions({
      updateStatement: () => Promise.reject(new HttpError(422, 'O enunciado é obrigatório.')),
    })
    renderReview(seed('q-0142'), '/questoes/x', services)
    await user.click(screen.getByRole('button', { name: 'Editar' }))
    const text = screen.getByRole('textbox', { name: /Texto do enunciado/ })
    await user.clear(text)
    await user.type(text, 'Novo enunciado')
    await user.click(screen.getByRole('button', { name: 'Salvar enunciado' }))
    expect(await screen.findByText(/^Alguns campos não passaram/)).toHaveTextContent(
      'Corrija os campos destacados e tente de novo.',
    )
    expect(screen.getByRole('textbox', { name: /Texto do enunciado/ })).toHaveValue(
      'Novo enunciado',
    )
  })

  it('cancela a edição sem salvar', async () => {
    const user = userEvent.setup()
    renderReview(seed('q-0142'))
    await user.click(screen.getByRole('button', { name: 'Editar' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('explica conflito 409 e recarrega a questão', async () => {
    const user = userEvent.setup()
    const services = withQuestions({ approve: () => Promise.reject(new HttpError(409, '')) })
    const { client } = renderReview(seed('q-0142'), '/questoes/x', services)
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    await user.click(screen.getByRole('button', { name: 'Aprovar e salvar' }))
    expect(await screen.findByText('A questão mudou de estado')).toBeInTheDocument()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['questions', 'detail', 'q-0142'] })
  })

  it('avisa quando a solução ainda não existe', () => {
    renderReview({ ...seed('q-0142'), solution: null, compilation: null })
    expect(screen.getByText('Solução indisponível')).toBeInTheDocument()
  })

  it('não tem violações sérias de acessibilidade', async () => {
    const { container } = renderReview(seed('q-0142'))
    expect(await blockingViolations(container)).toEqual([])
  })
})
