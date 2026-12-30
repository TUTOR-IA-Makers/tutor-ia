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
    [
      { path: '/questoes/:id', element: <ReviewView question={question} /> },
      { path: '/biblioteca', element: <p>Biblioteca</p> },
    ],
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
    expect(inputs).toHaveLength(3)
    expect(outputs).toHaveLength(3)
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
    expect(actions).toEqual([
      'Aprovar e salvar',
      'Solicitar regeneração',
      'Rejeitar',
      'Excluir questão',
    ])
  })

  it('mostra os três primeiros casos de teste como exemplos de entrada e saída', () => {
    const question = seed('q-0142')
    expect(question.testCases.length).toBeGreaterThan(3)
    renderReview(question)
    question.testCases.slice(0, 3).forEach((testCase, index) => {
      const number = String(index + 1)
      expect(screen.getByLabelText(`Entrada do exemplo ${number}`)).toHaveTextContent(
        testCase.input.trim(),
      )
      expect(screen.getByLabelText(`Saída do exemplo ${number}`)).toHaveTextContent(
        testCase.expectedOutput.trim(),
      )
    })
    expect(screen.queryByLabelText('Entrada do exemplo 4')).toBeNull()
  })

  it('mostra "Entrada:" e "Saída:" numa linha e a descrição na seguinte', () => {
    const question = seed('q-0144')
    renderReview(question)
    const input = screen.getByText(question.statement.input)
    expect(input.tagName).toBe('P')
    expect(input.previousElementSibling).toHaveTextContent(/^Entrada:$/)
    const output = screen.getByText(question.statement.output)
    expect(output.tagName).toBe('P')
    expect(output.previousElementSibling).toHaveTextContent(/^Saída:$/)
  })

  it('sem casos de teste, explica que os exemplos ainda vão aparecer', () => {
    renderReview({ ...seed('q-0142'), testCases: [] })
    expect(screen.getByText(/aparecem aqui quando os casos de teste forem gerados/)).toBeVisible()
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
    ).toEqual(['#', 'Entrada', 'Saída esperada', 'Saída obtida', 'Tempo', 'Resultado', 'Ações'])
    expect(
      within(table).getByRole('img', { name: 'Vem da execução da solução' }),
    ).toBeInTheDocument()
    expect(within(table).getAllByRole('img', { name: 'Passou' })).toHaveLength(6)
    expect(within(panel).getByRole('button', { name: 'Executar de novo' })).toBeInTheDocument()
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

  it('executa os casos pedindo o resultado ao servidor', async () => {
    const user = userEvent.setup()
    const base = seed('q-0142')
    const notRun: Question = {
      ...base,
      testCases: base.testCases.map((testCase) => ({
        ...testCase,
        actualOutput: null,
        passed: null,
      })),
    }
    const { services } = renderReview(notRun, '/questoes/q-0142?aba=testes', withQuestions({}))
    const run = vi.spyOn(services.questions, 'runTestCases')
    expect(screen.getByText('Ainda não executados')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Executar casos' }))
    expect(run).toHaveBeenCalledWith('q-0142')
    // The review screen receives the question as a prop; the fresh copy goes to the cache.
    await waitFor(() => {
      expect(run).toHaveReturnedWith(expect.any(Promise))
    })
    const updated = await (run.mock.results[0]?.value as Promise<Question>)
    expect(updated.testCases.every((testCase) => testCase.passed === true)).toBe(true)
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

  it('pede confirmação, exclui a questão e volta à biblioteca', async () => {
    const user = userEvent.setup()
    const { services, router } = renderReview(seed('q-0138'), '/questoes/q-0138')
    const remove = vi.spyOn(services.questions, 'remove')
    await user.click(screen.getByRole('button', { name: 'Excluir questão' }))
    const dialog = screen.getByRole('dialog', { name: 'Excluir questão?' })
    expect(dialog).toHaveTextContent('não pode ser recuperada')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(remove).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Excluir questão' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir questão' }),
    )
    expect(remove).toHaveBeenCalledWith('q-0138')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/biblioteca')
    })
    expect(await screen.findByText('Questão excluída')).toBeInTheDocument()
    await expect(services.questions.get('q-0138')).rejects.toMatchObject({ status: 404 })
  })

  it('mostra a recusa da exclusão e fica na questão', async () => {
    const user = userEvent.setup()
    const remove = () => Promise.reject(new HttpError(409, 'ainda gerando'))
    const { router } = renderReview(seed('q-0142'), '/questoes/q-0142', withQuestions({ remove }))
    await user.click(screen.getByRole('button', { name: 'Excluir questão' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir questão' }),
    )
    expect(await screen.findByText('A questão mudou de estado')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/questoes/q-0142')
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

  it('edita o enunciado e salva', async () => {
    const user = userEvent.setup()
    const { services } = renderReview(seed('q-0142'))
    const update = vi.spyOn(services.questions, 'updateStatement')
    await user.click(screen.getByRole('button', { name: 'Editar enunciado' }))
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
    await user.click(screen.getByRole('button', { name: 'Editar enunciado' }))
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
    await user.click(screen.getByRole('button', { name: 'Editar enunciado' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('explica o efeito de aprovar junto ao botão', () => {
    renderReview(seed('q-0142'))
    expect(screen.getByRole('button', { name: 'Aprovar e salvar' })).toHaveAccessibleDescription(
      'A questão fica pronta para exportar ao Moodle ou em PDF.',
    )
  })

  it('pede confirmação ao sair com o enunciado alterado e sem salvar', async () => {
    const user = userEvent.setup()
    const question = seed('q-0142')
    const { router } = renderReview(question)
    await user.click(screen.getByRole('button', { name: 'Editar enunciado' }))
    await user.type(screen.getByRole('textbox', { name: /Texto do enunciado/ }), ' Extra.')
    await user.click(screen.getByRole('link', { name: 'Biblioteca' }))
    const dialog = await screen.findByRole('dialog', { name: 'Descartar as alterações?' })
    await user.click(within(dialog).getByRole('button', { name: 'Continuar editando' }))
    expect(router.state.location.pathname).toBe('/questoes/x')
    expect(screen.getByRole('textbox', { name: /Texto do enunciado/ })).toHaveValue(
      `${question.statement.text} Extra.`,
    )
    await user.click(screen.getByRole('link', { name: 'Biblioteca' }))
    await user.click(await screen.findByRole('button', { name: 'Descartar e sair' }))
    expect(router.state.location.pathname).toBe('/biblioteca')
  })

  it('sai sem perguntar quando o enunciado não mudou', async () => {
    const user = userEvent.setup()
    const { router } = renderReview(seed('q-0142'))
    await user.click(screen.getByRole('button', { name: 'Editar enunciado' }))
    await user.click(screen.getByRole('link', { name: 'Biblioteca' }))
    expect(router.state.location.pathname).toBe('/biblioteca')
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

describe('ReviewView: edição da solução e dos casos', () => {
  it('edita a solução avisando que as saídas serão recalculadas', async () => {
    const user = userEvent.setup()
    const question = seed('q-0142')
    const { services } = renderReview(question)
    const update = vi.spyOn(services.questions, 'updateSolution')
    await user.click(screen.getByRole('button', { name: 'Editar solução' }))
    const code = screen.getByRole('textbox', { name: /Código da solução/ })
    expect(code).toHaveValue(question.solution)
    expect(code).toHaveAccessibleDescription(/As saídas esperadas passam a ser o que ela imprimir/)
    await user.type(code, '// revisada')
    await user.click(screen.getByRole('button', { name: 'Salvar e recalcular' }))
    expect(update).toHaveBeenCalledWith('q-0142', `${question.solution ?? ''}// revisada`)
    expect(await screen.findByText('Solução salva')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /Código da solução/ })).toBeNull()
  })

  it('mostra o motivo ao lado do código quando o servidor recusa a solução', async () => {
    const user = userEvent.setup()
    const services = withQuestions({
      updateSolution: () =>
        Promise.reject(new HttpError(422, "solucao.c:4: error: expected ';' before 'return'")),
    })
    renderReview(seed('q-0142'), '/questoes/x', services)
    await user.click(screen.getByRole('button', { name: 'Editar solução' }))
    await user.click(screen.getByRole('button', { name: 'Salvar e recalcular' }))
    expect(await screen.findByText('A solução não foi salva')).toBeInTheDocument()
    expect(screen.getByText(/expected ';' before 'return'/)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /Código da solução/ })).toBeInTheDocument()
    expect(screen.queryByText('Dados inválidos')).toBeNull()
  })

  it('pede confirmação ao sair com a solução alterada e sem salvar', async () => {
    const user = userEvent.setup()
    const { router } = renderReview(seed('q-0142'))
    await user.click(screen.getByRole('button', { name: 'Editar solução' }))
    await user.type(screen.getByRole('textbox', { name: /Código da solução/ }), ' ')
    await user.click(screen.getByRole('link', { name: 'Biblioteca' }))
    expect(await screen.findByRole('dialog', { name: 'Descartar as alterações?' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/questoes/x')
  })

  it('edita a entrada de um caso e pede a saída ao servidor', async () => {
    const user = userEvent.setup()
    const question = seed('q-0142')
    const first = at(question.testCases, 0)
    const { services } = renderReview(question, '/questoes/x?aba=testes')
    const update = vi.spyOn(services.questions, 'updateTestCaseInput')
    await user.click(screen.getByRole('button', { name: 'Editar a entrada do caso 1' }))
    const input = screen.getByRole('textbox', { name: 'Entrada do caso 1' })
    expect(input).toHaveValue(first.input)
    expect(input).toHaveAccessibleDescription('A saída esperada é recalculada ao salvar.')
    await user.clear(input)
    await user.type(input, '2024')
    await user.click(screen.getByRole('button', { name: 'Salvar caso' }))
    expect(update).toHaveBeenCalledWith('q-0142', first.id, '2024')
    expect(await screen.findByText('Caso salvo')).toBeInTheDocument()
  })

  it('mostra quanto tempo cada caso levou na última execução', () => {
    const question = seed('q-0142')
    const [first, ...rest] = question.testCases
    if (!first) throw new Error('fixture')
    renderReview(
      {
        ...question,
        testCases: [{ ...first, timeMs: 12 }, ...rest.map((c) => ({ ...c, timeMs: null }))],
      },
      '/questoes/x?aba=testes',
    )
    expect(screen.getByRole('columnheader', { name: 'Tempo' })).toBeInTheDocument()
    expect(screen.getByText('12 ms')).toBeInTheDocument()
  })

  it('inclui um caso com a entrada digitada e pede a saída ao servidor', async () => {
    const user = userEvent.setup()
    const { services } = renderReview(seed('q-0142'), '/questoes/x?aba=testes')
    const add = vi.spyOn(services.questions, 'addTestCase')
    await user.click(screen.getByRole('button', { name: 'Adicionar caso' }))
    const input = screen.getByRole('textbox', { name: 'Entrada do novo caso' })
    expect(input).toHaveAccessibleDescription('A saída esperada vem da execução da solução.')
    await user.type(input, '7 8')
    await user.click(screen.getByRole('button', { name: 'Incluir caso' }))
    expect(add).toHaveBeenCalledWith('q-0142', '7 8')
    expect(await screen.findByText('Caso incluído')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Entrada do novo caso' })).toBeNull()
  })

  it('mostra o motivo ao lado quando o servidor recusa o caso novo', async () => {
    const user = userEvent.setup()
    const services = withQuestions({
      addTestCase: () =>
        Promise.reject(new HttpError(422, 'Input 3 of 3 did not terminate within the time limit.')),
    })
    renderReview(seed('q-0142'), '/questoes/x?aba=testes', services)
    await user.click(screen.getByRole('button', { name: 'Adicionar caso' }))
    await user.type(screen.getByRole('textbox', { name: 'Entrada do novo caso' }), '-1')
    await user.click(screen.getByRole('button', { name: 'Incluir caso' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('O caso não foi incluído')
    expect(screen.getByText(/did not terminate/)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Entrada do novo caso' })).toHaveValue('-1')
  })

  it('leva o foco ao campo do caso novo e o devolve ao botão ao cancelar', async () => {
    const user = userEvent.setup()
    renderReview(seed('q-0142'), '/questoes/x?aba=testes')
    await user.click(screen.getByRole('button', { name: 'Adicionar caso' }))
    expect(screen.getByRole('textbox', { name: 'Entrada do novo caso' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('button', { name: 'Adicionar caso' })).toHaveFocus()
  })

  it('uma edição por vez: o caso novo aberto desliga as linhas, e vice-versa', async () => {
    const user = userEvent.setup()
    renderReview(seed('q-0142'), '/questoes/x?aba=testes')
    await user.click(screen.getByRole('button', { name: 'Adicionar caso' }))
    expect(screen.getByRole('button', { name: 'Editar a entrada do caso 1' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remover o caso 1' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Editar a entrada do caso 1' }))
    expect(screen.getByRole('button', { name: 'Adicionar caso' })).toBeDisabled()
  })

  it('não deixa incluir caso quando a questão já tem 20', () => {
    const base = seed('q-0142')
    const first = at(base.testCases, 0)
    const twenty = Array.from({ length: 20 }, (_, index) => ({
      ...first,
      id: `caso-${String(index + 1)}`,
    }))
    renderReview({ ...base, testCases: twenty }, '/questoes/x?aba=testes')
    expect(screen.getByRole('button', { name: 'Adicionar caso' })).toBeDisabled()
  })

  it('remove um caso depois de confirmar', async () => {
    const user = userEvent.setup()
    const question = seed('q-0142')
    const { services } = renderReview(question, '/questoes/x?aba=testes')
    const remove = vi.spyOn(services.questions, 'removeTestCase')
    await user.click(screen.getByRole('button', { name: 'Remover o caso 2' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remover o caso 2?' })
    expect(dialog).toHaveAccessibleDescription(
      `A questão fica com ${String(question.testCases.length - 1)} casos de teste.`,
    )
    await user.click(within(dialog).getByRole('button', { name: 'Remover caso' }))
    expect(remove).toHaveBeenCalledWith('q-0142', at(question.testCases, 1).id)
    expect(await screen.findByText('Caso removido')).toBeInTheDocument()
  })

  it('não deixa remover o último caso', () => {
    const base = seed('q-0142')
    renderReview({ ...base, testCases: [at(base.testCases, 0)] }, '/questoes/x?aba=testes')
    expect(screen.getByRole('button', { name: 'Remover o caso 1' })).toBeDisabled()
  })

  it('não oferece edição numa questão aprovada', async () => {
    const user = userEvent.setup()
    renderReview(seed('q-0138'))
    expect(screen.queryByRole('button', { name: 'Editar solução' })).toBeNull()
    await user.click(screen.getByRole('tab', { name: /Casos de teste/ }))
    expect(screen.queryByRole('button', { name: /Editar a entrada/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Remover o caso/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Adicionar caso' })).toBeNull()
  })

  it('a tela com os controles de edição continua sem violações de acessibilidade', async () => {
    const { container } = renderReview(seed('q-0142'), '/questoes/x?aba=testes')
    expect(await blockingViolations(container)).toEqual([])
  })
})
