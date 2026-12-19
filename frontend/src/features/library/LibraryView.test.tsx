import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EMPTY_FILTERS } from '@/domain'
import { GENERATION_POLL_MS } from '@/features/questions'
import { HttpError } from '@/lib/http'
import { saveFile } from '@/lib/dom'
import { blockingViolations } from '@/test/axe'
import { renderInRouter } from '@/test/render'
import { createTestServices } from '@/test/render'
import type { QuestionList } from '@/services'
import { withQuestions } from '@/test/services'
import { LibraryView } from './LibraryView'

const EMPTY_LIST: QuestionList = {
  items: [],
  counts: { contentIds: {}, difficulties: {}, statuses: {} },
  libraryTotal: 0,
}

vi.mock('@/lib/dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dom')>()),
  saveFile: vi.fn(),
}))

async function renderLibrary(path = '/biblioteca', services = withQuestions({})) {
  const view = renderInRouter(<LibraryView />, path, { services })
  await screen.findByRole(path.includes('modo=lista') ? 'table' : 'list', { name: 'Questões' })
  return view
}

const titlesIn = (container: HTMLElement) =>
  within(container)
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent)

const rowCodes = () =>
  within(screen.getByRole('table', { name: 'Questões' }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0]?.textContent)

describe('LibraryView', () => {
  it('lista as questões em cards, do status mais avançado ao menos, e leva à questão pelo título', async () => {
    await renderLibrary()
    const list = screen.getByRole('list', { name: 'Questões' })
    expect(within(list).getAllByRole('article')).toHaveLength(7)
    expect(titlesIn(list).slice(0, 3)).toEqual([
      'Inversão de vetor in-place',
      'Cálculo de média ponderada',
      'Maior de três números',
    ])
    expect(screen.getByRole('link', { name: 'Maior de três números' })).toHaveAttribute(
      'href',
      '/questoes/q-0138',
    )
    expect(screen.getByRole('link', { name: 'Gerar questão' })).toHaveAttribute('href', '/gerar')
    expect(screen.queryByRole('link', { name: /Revisar/ })).toBeNull()
  })

  it('mostra os filtros só na lateral, com contagem, e nenhuma etiqueta de filtro ativo', async () => {
    const user = userEvent.setup()
    await renderLibrary('/biblioteca?estado=APROVADA')
    const side = screen.getByRole('complementary', { name: 'Filtros' })
    expect(within(side).getByRole('group', { name: 'Status' })).toBeInTheDocument()
    expect(within(side).getByRole('group', { name: 'Dificuldade' })).toBeInTheDocument()
    expect(within(side).getByRole('group', { name: 'Conteúdo' })).toBeInTheDocument()
    expect(within(side).getByRole('checkbox', { name: 'Aprovada, 3' })).toBeChecked()
    expect(within(side).getByRole('checkbox', { name: 'Aguardando revisão, 2' })).not.toBeChecked()
    const results = screen.getByRole('region', { name: 'Resultados' })
    expect(within(results).queryByRole('checkbox')).toBeNull()
    expect(within(results).queryByText('Aprovada')).toBeNull()
    expect(screen.getByText('3 de 7 questões')).toBeInTheDocument()
    expect(within(side).queryByRole('button', { name: /Limpar/ })).toBeNull()
    await user.click(within(results).getByRole('button', { name: 'Limpar filtros' }))
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(7)
    })
  })

  it('atualiza sozinha enquanto alguma questão está sendo gerada, e para depois', async () => {
    const base = createTestServices()
    const seeded = await base.questions.list(EMPTY_FILTERS)
    const settled = seeded.items.map((question) => ({
      ...question,
      status: question.status === 'GERANDO' ? ('GERADA' as const) : question.status,
    }))
    const [first, ...rest] = settled
    if (!first) throw new Error('the seed has no questions')
    const list = vi
      .fn()
      .mockResolvedValueOnce({ ...seeded, items: [{ ...first, status: 'GERANDO' }, ...rest] })
      .mockResolvedValue({ ...seeded, items: settled })
    await renderLibrary('/biblioteca', withQuestions({ list }, base))

    await waitFor(
      () => {
        expect(list).toHaveBeenCalledTimes(2)
      },
      { timeout: 3 * GENERATION_POLL_MS },
    )
    await new Promise((resolve) => setTimeout(resolve, 2 * GENERATION_POLL_MS))
    expect(list).toHaveBeenCalledTimes(2)
  }, 15_000)

  it('filtra por status e grava o filtro no endereço', async () => {
    const user = userEvent.setup()
    const { router } = await renderLibrary()
    await user.click(screen.getByRole('checkbox', { name: /^Aprovada/ }))
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(3)
    })
    expect(router.state.location.search).toBe('?estado=APROVADA')
  })

  it('soma as questões de vários status marcados', async () => {
    const user = userEvent.setup()
    const { router } = await renderLibrary('/biblioteca?estado=APROVADA')
    await user.click(screen.getByRole('checkbox', { name: /^Aguardando revisão/ }))
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(5)
    })
    expect(router.state.location.search).toBe('?estado=APROVADA&estado=GERADA')
  })

  it('combina grupos com E e lê filtros do endereço ao abrir', async () => {
    await renderLibrary('/biblioteca?conteudo=vetores&dificuldade=dificil')
    expect(
      screen.getAllByRole('article').map((card) => card.getAttribute('aria-labelledby')),
    ).toEqual(['q-0144-title'])
    expect(screen.getByRole('checkbox', { name: /^Vetores/ })).toBeChecked()
  })

  it('busca pelo título com atraso para não sobrecarregar o servidor', async () => {
    const user = userEvent.setup()
    const { router } = await renderLibrary()
    await user.type(screen.getByRole('searchbox', { name: 'Buscar por título' }), 'bissexto')
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(1)
    })
    expect(router.state.location.search).toBe('?busca=bissexto')
  })

  it('anuncia a contagem numa região viva educada', async () => {
    await renderLibrary()
    expect(screen.getByText('7 questões')).toHaveAttribute('role', 'status')
  })

  describe('ordenação', () => {
    it('agrupa por critério único, inverte ao clicar no ativo e grava no endereço', async () => {
      const user = userEvent.setup()
      const { router } = await renderLibrary()
      const group = screen.getByRole('group', { name: 'Ordenar por' })
      const buttons = within(group).getAllByRole('button')
      expect(buttons.map((button) => button.textContent)).toEqual([
        'Status, crescente',
        'Dificuldade',
        'Data',
      ])
      expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual([
        'true',
        'false',
        'false',
      ])

      await user.click(within(group).getByRole('button', { name: 'Data' }))
      expect(within(group).getByRole('button', { name: /^Data/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(within(group).getByRole('button', { name: /^Status/ })).toHaveAttribute(
        'aria-pressed',
        'false',
      )
      expect(titlesIn(screen.getByRole('list', { name: 'Questões' }))[0]).toBe(
        'Busca binária iterativa',
      )
      expect(router.state.location.search).toBe('?ordem=data')

      await user.click(within(group).getByRole('button', { name: /^Data/ }))
      expect(within(group).getByRole('button', { name: /^Data/ })).toHaveTextContent('crescente')
      expect(titlesIn(screen.getByRole('list', { name: 'Questões' }))[0]).toBe(
        'Maior de três números',
      )
      expect(router.state.location.search).toBe('?ordem=data&sentido=asc')
    })

    it('ordena por dificuldade e lê a ordem do endereço', async () => {
      await renderLibrary('/biblioteca?ordem=dificuldade&sentido=desc')
      expect(titlesIn(screen.getByRole('list', { name: 'Questões' }))[0]).toBe(
        'Busca binária iterativa',
      )
      expect(
        within(screen.getByRole('group', { name: 'Ordenar por' })).getByRole('button', {
          name: /^Dificuldade/,
        }),
      ).toHaveTextContent('decrescente')
    })

    it('mantém filtros ao ordenar', async () => {
      const user = userEvent.setup()
      const { router } = await renderLibrary('/biblioteca?estado=APROVADA')
      await user.click(screen.getByRole('button', { name: 'Dificuldade' }))
      expect(router.state.location.search).toBe('?estado=APROVADA&ordem=dificuldade')
    })
  })

  describe('modo de exibição', () => {
    it('alterna entre cards e lista, grava no endereço e mantém a ordenação', async () => {
      const user = userEvent.setup()
      const { router } = await renderLibrary('/biblioteca?ordem=data')
      const modes = screen.getByRole('group', { name: 'Modo de exibição' })
      expect(within(modes).getByRole('button', { name: 'Cards' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await user.click(within(modes).getByRole('button', { name: 'Lista' }))
      expect(screen.queryByRole('list', { name: 'Questões' })).toBeNull()
      expect(within(modes).getByRole('button', { name: 'Lista' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(rowCodes()).toEqual(['#0144', '#0143', '#0142', '#0141', '#0140', '#0139', '#0138'])
      expect(router.state.location.search).toBe('?ordem=data&modo=lista')

      await user.click(within(modes).getByRole('button', { name: 'Cards' }))
      expect(screen.getByRole('list', { name: 'Questões' })).toBeInTheDocument()
      expect(router.state.location.search).toBe('?ordem=data')
    })

    it('na lista, os cabeçalhos ordenam em sincronia com a barra', async () => {
      const user = userEvent.setup()
      await renderLibrary('/biblioteca?modo=lista')
      const table = screen.getByRole('table', { name: 'Questões' })
      const status = within(table).getByRole('columnheader', { name: 'Status' })
      expect(status).toHaveAttribute('aria-sort', 'ascending')
      expect(within(table).getByRole('columnheader', { name: 'Criada em' })).not.toHaveAttribute(
        'aria-sort',
      )
      expect(within(table).getByRole('columnheader', { name: 'Questão' })).not.toHaveAttribute(
        'aria-sort',
      )

      await user.click(within(table).getByRole('button', { name: 'Criada em' }))
      expect(within(table).getByRole('columnheader', { name: 'Criada em' })).toHaveAttribute(
        'aria-sort',
        'descending',
      )
      expect(status).not.toHaveAttribute('aria-sort')
      expect(rowCodes()[0]).toBe('#0144')
      expect(
        within(screen.getByRole('group', { name: 'Ordenar por' })).getByRole('button', {
          name: /^Data/,
        }),
      ).toHaveAttribute('aria-pressed', 'true')
    })

    it('na lista, mostra código, status, título com conteúdo, dificuldade e data', async () => {
      await renderLibrary('/biblioteca?modo=lista')
      const row = screen.getByRole('row', { name: /Maior de três números/ })
      expect(within(row).getByText('#0138')).toBeInTheDocument()
      expect(within(row).getByText('03/11/2026')).toHaveAttribute(
        'datetime',
        '2026-11-03T14:10:00Z',
      )
      expect(within(row).getByRole('img', { name: 'Aprovada' })).toBeInTheDocument()
      expect(within(row).getByText('Condicionais')).toBeInTheDocument()
      expect(within(row).getByRole('link', { name: 'Maior de três números' })).toHaveAttribute(
        'href',
        '/questoes/q-0138',
      )
      expect(within(row).getByText('Muito fácil')).toBeInTheDocument()
    })
  })

  it('orienta quando o filtro não encontra nada e limpa os filtros', async () => {
    const user = userEvent.setup()
    renderInRouter(<LibraryView />, '/biblioteca?busca=inexistente', {
      services: withQuestions({}),
    })
    expect(
      await screen.findByRole('heading', { name: 'Nenhuma questão com esses filtros' }),
    ).toBeInTheDocument()
    // The empty state offers its own button, after the one in the toolbar.
    const buttons = screen.getAllByRole('button', { name: 'Limpar filtros' })
    expect(buttons).toHaveLength(2)
    const fromEmptyState = buttons[1]
    if (!fromEmptyState) throw new Error('botão da tela vazia')
    await user.click(fromEmptyState)
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(7)
    })
    expect(screen.getByRole('searchbox')).toHaveValue('')
  })

  it('limpa os filtros pelo botão do topo, que só aparece com filtro ativo', async () => {
    const user = userEvent.setup()
    renderInRouter(<LibraryView />, '/biblioteca?estado=APROVADA', {
      services: withQuestions({}),
    })
    const results = screen.getByRole('region', { name: 'Resultados' })
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(3)
    })
    await user.click(within(results).getByRole('button', { name: 'Limpar filtros' }))
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(7)
    })
    expect(within(results).queryByRole('button', { name: 'Limpar filtros' })).toBeNull()
  })

  it('mostra estado vazio convidando a gerar a primeira questão', async () => {
    renderInRouter(<LibraryView />, '/biblioteca', {
      services: withQuestions({ list: () => Promise.resolve(EMPTY_LIST) }),
    })
    expect(await screen.findByRole('link', { name: 'Gerar primeira questão' })).toHaveAttribute(
      'href',
      '/gerar',
    )
    expect(screen.getByRole('heading', { name: 'Sua biblioteca está vazia' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).toBeNull()
  })

  it('pede a lista e as contagens dos filtros numa requisição só', async () => {
    const services = withQuestions({})
    const list = vi.spyOn(services.questions, 'list')
    await renderLibrary('/biblioteca?status=aprovada', services)
    expect(list).toHaveBeenCalledTimes(1)
    const filters = screen.getByRole('complementary', { name: 'Filtros' })
    // The status group ignores its own choice: the other statuses still count.
    expect(within(filters).getByRole('checkbox', { name: /Aguardando revisão, 2/ })).toBeVisible()
  })

  it('explica a falha e permite tentar de novo', async () => {
    const user = userEvent.setup()
    const list = vi.fn().mockRejectedValueOnce(new HttpError(500, '')).mockResolvedValue(EMPTY_LIST)
    renderInRouter(<LibraryView />, '/biblioteca', { services: withQuestions({ list }) })
    expect(await screen.findByRole('alert')).toHaveTextContent('Erro no servidor')
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Sua biblioteca está vazia')).toBeInTheDocument()
  })

  describe('modo selecionar', () => {
    it('só mostra caixas depois de ativar o modo, em tudo que já terminou de gerar', async () => {
      const user = userEvent.setup()
      await renderLibrary()
      const results = screen.getByRole('region', { name: 'Resultados' })
      expect(within(results).queryByRole('checkbox')).toBeNull()
      expect(screen.queryByRole('region', { name: 'Questões selecionadas' })).toBeNull()

      const toggle = screen.getByRole('button', { name: 'Selecionar' })
      expect(toggle).toHaveAttribute('aria-pressed', 'false')
      await user.click(toggle)
      expect(toggle).toHaveAttribute('aria-pressed', 'true')
      // Seven seeded questions, one still generating.
      expect(within(results).getAllByRole('checkbox')).toHaveLength(6)
      expect(screen.queryByRole('checkbox', { name: 'Selecionar Soma de um vetor' })).toBeNull()
      expect(screen.getByRole('region', { name: 'Questões selecionadas' })).toHaveTextContent(
        '0 questões selecionadas',
      )
      expect(screen.getByRole('button', { name: 'Exportar XML' })).toBeDisabled()
      expect(screen.queryByRole('link', { name: 'Ano bissexto' })).toBeNull()
    })

    it('clicar num card alterna a seleção sem navegar', async () => {
      const user = userEvent.setup()
      const { router } = await renderLibrary()
      await user.click(screen.getByRole('button', { name: 'Selecionar' }))
      const card = screen.getByRole('article', { name: 'Maior de três números' })
      await user.click(card)
      expect(
        screen.getByRole('checkbox', { name: 'Selecionar Maior de três números' }),
      ).toBeChecked()
      expect(router.state.location.pathname).toBe('/biblioteca')
      await user.click(card)
      expect(
        screen.getByRole('checkbox', { name: 'Selecionar Maior de três números' }),
      ).not.toBeChecked()

      await user.click(screen.getByRole('article', { name: 'Soma de um vetor' }))
      expect(screen.getByRole('region', { name: 'Questões selecionadas' })).toHaveTextContent(
        '0 questões selecionadas',
      )
    })

    it('na lista, as caixas aparecem só no modo', async () => {
      const user = userEvent.setup()
      await renderLibrary('/biblioteca?modo=lista')
      const table = screen.getByRole('table', { name: 'Questões' })
      expect(within(table).queryByRole('checkbox')).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Selecionar' }))
      expect(within(table).getAllByRole('checkbox')).toHaveLength(6)
      await user.click(
        within(table).getByRole('checkbox', { name: 'Selecionar Maior de três números' }),
      )
      expect(screen.getByRole('region', { name: 'Questões selecionadas' })).toHaveTextContent(
        '1 questão selecionada',
      )
    })

    it('seleciona todas, exporta o XML das aprovadas e cancela limpando a seleção', async () => {
      const user = userEvent.setup()
      const save = vi.mocked(saveFile)
      await renderLibrary()
      await user.click(screen.getByRole('button', { name: 'Selecionar' }))
      const bar = screen.getByRole('region', { name: 'Questões selecionadas' })
      await user.click(within(bar).getByRole('button', { name: 'Selecionar todas' }))
      expect(bar).toHaveTextContent('6 questões selecionadas')
      expect(bar).toHaveTextContent('3 aprovadas para exportar')
      expect(within(bar).getByRole('button', { name: 'Selecionar todas' })).toBeDisabled()

      await user.click(within(bar).getByRole('button', { name: 'Exportar XML' }))
      const dialog = screen.getByRole('dialog', { name: 'Exportar questões' })
      expect(within(dialog).getByText('Maior de três números')).toBeInTheDocument()
      expect(within(dialog).queryByText('Ano bissexto')).toBeNull()
      await user.click(within(dialog).getByRole('button', { name: 'Baixar XML' }))
      await waitFor(() => {
        expect(save).toHaveBeenCalledOnce()
      })
      expect(save.mock.calls[0]?.[0].filename).toBe('questoes_milani.xml')
      await user.click(within(dialog).getByRole('button', { name: 'Voltar à biblioteca' }))
      expect(screen.queryByRole('dialog')).toBeNull()

      await user.click(within(bar).getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('region', { name: 'Questões selecionadas' })).toBeNull()
      expect(screen.queryByRole('checkbox', { name: /^Selecionar/ })).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Selecionar' }))
      expect(screen.getByRole('region', { name: 'Questões selecionadas' })).toHaveTextContent(
        '0 questões selecionadas',
      )
    })

    it('exporta só as aprovadas de uma seleção misturada', async () => {
      const user = userEvent.setup()
      await renderLibrary()
      await user.click(screen.getByRole('button', { name: 'Selecionar' }))
      await user.click(screen.getByRole('checkbox', { name: 'Selecionar Maior de três números' }))
      await user.click(screen.getByRole('checkbox', { name: 'Selecionar Ano bissexto' }))
      const bar = screen.getByRole('region', { name: 'Questões selecionadas' })
      expect(bar).toHaveTextContent('1 aprovada para exportar')

      await user.click(within(bar).getByRole('button', { name: 'Exportar XML' }))
      const dialog = screen.getByRole('dialog', { name: 'Exportar questões' })
      expect(within(dialog).getByText('Maior de três números')).toBeInTheDocument()
      expect(within(dialog).queryByText('Ano bissexto')).toBeNull()
    })

    it('abre a lista em PDF das aprovadas selecionadas numa aba nova', async () => {
      const user = userEvent.setup()
      const open = vi.spyOn(window, 'open').mockReturnValue(null)
      await renderLibrary()
      await user.click(screen.getByRole('button', { name: 'Selecionar' }))
      await user.click(screen.getByRole('checkbox', { name: 'Selecionar Maior de três números' }))
      await user.click(screen.getByRole('checkbox', { name: 'Selecionar Ano bissexto' }))
      await user.click(screen.getByRole('button', { name: 'Exportar PDF' }))
      // Only the approved one: the PDF goes to students.
      expect(open).toHaveBeenCalledWith('/questoes/imprimir?ids=q-0138', '_blank', 'noopener')
      open.mockRestore()
    })

    it('sem aprovada na seleção, as exportações ficam desabilitadas', async () => {
      const user = userEvent.setup()
      await renderLibrary()
      await user.click(screen.getByRole('button', { name: 'Selecionar' }))
      await user.click(screen.getByRole('checkbox', { name: 'Selecionar Ano bissexto' }))
      const bar = screen.getByRole('region', { name: 'Questões selecionadas' })
      expect(bar).toHaveTextContent('nenhuma aprovada para exportar')
      expect(within(bar).getByRole('button', { name: 'Exportar XML' })).toBeDisabled()
      expect(within(bar).getByRole('button', { name: 'Exportar PDF' })).toBeDisabled()
    })

    it('seleciona todas, confirma e exclui em massa', async () => {
      const user = userEvent.setup()
      const { services } = await renderLibrary()
      const removeMany = vi.spyOn(services.questions, 'removeMany')
      await user.click(screen.getByRole('button', { name: 'Selecionar' }))
      const bar = screen.getByRole('region', { name: 'Questões selecionadas' })
      await user.click(within(bar).getByRole('button', { name: 'Selecionar todas' }))

      await user.click(within(bar).getByRole('button', { name: 'Excluir' }))
      const dialog = screen.getByRole('dialog', { name: 'Excluir 6 questões?' })
      expect(within(dialog).getByText('Fatorial sem repetição')).toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
      expect(removeMany).not.toHaveBeenCalled()

      await user.click(within(bar).getByRole('button', { name: 'Excluir' }))
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir questões' }),
      )
      expect(await screen.findByText('6 questões excluídas')).toBeInTheDocument()
      expect(removeMany).toHaveBeenCalledOnce()
      await waitFor(() => {
        expect(screen.getAllByRole('article')).toHaveLength(1)
      })
      expect(bar).toHaveTextContent('0 questões selecionadas')
    })

    it('mostra a recusa da exclusão em massa e mantém as questões', async () => {
      const user = userEvent.setup()
      const removeMany = () => Promise.reject(new HttpError(409, 'ainda gerando'))
      await renderLibrary('/biblioteca', withQuestions({ removeMany }))
      await user.click(screen.getByRole('button', { name: 'Selecionar' }))
      await user.click(screen.getByRole('checkbox', { name: 'Selecionar Ano bissexto' }))
      await user.click(screen.getByRole('button', { name: 'Excluir' }))
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir questão' }),
      )
      expect(await screen.findByText('A questão mudou de estado')).toBeInTheDocument()
      expect(screen.getAllByRole('article')).toHaveLength(7)
    })
  })

  it('não tem violações sérias de acessibilidade nos dois modos', async () => {
    const user = userEvent.setup()
    const { container } = await renderLibrary()
    expect(await blockingViolations(container)).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Lista' }))
    await user.click(screen.getByRole('button', { name: 'Selecionar' }))
    expect(await blockingViolations(container)).toEqual([])
  })
})
