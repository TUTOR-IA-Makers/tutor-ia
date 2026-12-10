import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EMPTY_FILTERS } from '@/domain'
import { GENERATION_POLL_MS } from '@/features/questions'
import { HttpError } from '@/lib/http'
import { saveFile } from '@/lib/dom'
import { blockingViolations } from '@/test/axe'
import { renderInRouter } from '@/test/render'
import { createTestServices } from '@/test/render'
import { withQuestions } from '@/test/services'
import { LibraryView } from './LibraryView'

vi.mock('@/lib/dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dom')>()),
  saveFile: vi.fn(),
}))

async function renderLibrary(path = '/biblioteca', services = withQuestions({})) {
  const view = renderInRouter(<LibraryView />, path, { services })
  await screen.findByRole('list', { name: 'Questões' })
  return view
}

describe('LibraryView', () => {
  it('lista as questões em cards com estado e ação', async () => {
    await renderLibrary()
    const cards = within(screen.getByRole('list', { name: 'Questões' })).getAllByRole('article')
    expect(cards).toHaveLength(7)
    expect(screen.getByRole('link', { name: 'Gerar questão' })).toHaveAttribute('href', '/gerar')
  })

  it('atualiza sozinha enquanto alguma questão está sendo gerada, e para depois', async () => {
    const base = createTestServices()
    const seeded = await base.questions.list(EMPTY_FILTERS)
    const settled = seeded.map((question) => ({
      ...question,
      status: question.status === 'GERANDO' ? ('GERADA' as const) : question.status,
    }))
    const [first, ...rest] = settled
    if (!first) throw new Error('the seed has no questions')
    const list = vi
      .fn()
      .mockResolvedValueOnce([{ ...first, status: 'GERANDO' }, ...rest])
      .mockResolvedValue(settled)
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
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'APROVADA')
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(3)
    })
    expect(router.state.location.search).toBe('?estado=APROVADA')
  })

  it('lê filtros do endereço ao abrir', async () => {
    await renderLibrary('/biblioteca?conteudo=vetores&dificuldade=dificil')
    expect(
      screen.getAllByRole('article').map((card) => card.getAttribute('aria-labelledby')),
    ).toEqual(['q-0144-title'])
    expect(screen.getByRole('combobox', { name: 'Conteúdo' })).toHaveValue('vetores')
  })

  it('busca pelo título com atraso para não sobrecarregar o servidor', async () => {
    const user = userEvent.setup()
    const { router } = await renderLibrary()
    await user.type(screen.getByRole('searchbox', { name: 'Buscar questões' }), 'bissexto')
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(1)
    })
    expect(router.state.location.search).toBe('?busca=bissexto')
  })

  it('orienta quando o filtro não encontra nada e limpa os filtros', async () => {
    const user = userEvent.setup()
    renderInRouter(<LibraryView />, '/biblioteca?busca=inexistente', {
      services: withQuestions({}),
    })
    expect(
      await screen.findByRole('heading', { name: 'Nenhuma questão com esses filtros' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(7)
    })
    expect(screen.getByRole('searchbox')).toHaveValue('')
  })

  it('mostra estado vazio convidando a gerar a primeira questão', async () => {
    renderInRouter(<LibraryView />, '/biblioteca', {
      services: withQuestions({ list: () => Promise.resolve([]) }),
    })
    expect(await screen.findByRole('link', { name: 'Gerar primeira questão' })).toHaveAttribute(
      'href',
      '/gerar',
    )
    expect(screen.getByRole('heading', { name: 'Sua biblioteca está vazia' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).toBeNull()
  })

  it('explica a falha e permite tentar de novo', async () => {
    const user = userEvent.setup()
    const list = vi.fn().mockRejectedValueOnce(new HttpError(500, '')).mockResolvedValue([])
    renderInRouter(<LibraryView />, '/biblioteca', { services: withQuestions({ list }) })
    expect(await screen.findByRole('alert')).toHaveTextContent('Erro no servidor')
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Sua biblioteca está vazia')).toBeInTheDocument()
  })

  it('seleciona o que já terminou de gerar e exporta o XML das aprovadas', async () => {
    const user = userEvent.setup()
    const save = vi.mocked(saveFile)
    await renderLibrary()
    // Seven seeded questions, one still generating.
    expect(screen.getAllByRole('checkbox')).toHaveLength(6)
    expect(screen.queryByRole('checkbox', { name: 'Selecionar Soma de um vetor' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Questões selecionadas' })).toBeNull()

    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Maior de três números' }))
    await user.click(
      screen.getByRole('checkbox', { name: 'Selecionar Cálculo de média ponderada' }),
    )
    const bar = screen.getByRole('region', { name: 'Questões selecionadas' })
    expect(bar).toHaveTextContent('2 questões selecionadas')
    expect(bar).toHaveTextContent('todas aprovadas')

    await user.click(within(bar).getByRole('button', { name: 'Exportar XML' }))
    const dialog = screen.getByRole('dialog', { name: 'Exportar questões' })
    expect(within(dialog).getByText('Maior de três números')).toBeInTheDocument()
    expect(within(dialog).getByText('questoes_milani.xml')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Baixar XML' }))
    await waitFor(() => {
      expect(save).toHaveBeenCalledOnce()
    })
    expect(save.mock.calls[0]?.[0].filename).toBe('questoes_milani.xml')
    expect(within(dialog).getByText('XML exportado')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Voltar à biblioteca' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('exporta só as aprovadas de uma seleção misturada', async () => {
    const user = userEvent.setup()
    await renderLibrary()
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
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Maior de três números' }))
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Ano bissexto' }))
    await user.click(screen.getByRole('button', { name: 'Exportar PDF' }))
    // Only the approved one: the PDF goes to students.
    expect(open).toHaveBeenCalledWith('/questoes/imprimir?ids=q-0138', '_blank', 'noopener')
    open.mockRestore()
  })

  it('sem aprovada na seleção, não oferece exportar', async () => {
    const user = userEvent.setup()
    await renderLibrary()
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Ano bissexto' }))
    const bar = screen.getByRole('region', { name: 'Questões selecionadas' })
    expect(bar).toHaveTextContent('nenhuma aprovada para exportar')
    expect(within(bar).queryByRole('button', { name: 'Exportar XML' })).toBeNull()
    expect(within(bar).queryByRole('button', { name: 'Exportar PDF' })).toBeNull()
  })

  it('seleciona todas, confirma e exclui em massa', async () => {
    const user = userEvent.setup()
    const { services } = await renderLibrary()
    const removeMany = vi.spyOn(services.questions, 'removeMany')

    await user.click(screen.getByRole('button', { name: 'Selecionar todas (6)' }))
    const bar = screen.getByRole('region', { name: 'Questões selecionadas' })
    expect(bar).toHaveTextContent('6 questões selecionadas')
    expect(within(bar).queryByRole('button', { name: 'Selecionar todas' })).toBeNull()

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
    expect(screen.queryByRole('region', { name: 'Questões selecionadas' })).toBeNull()
  })

  it('mostra a recusa da exclusão em massa e mantém as questões', async () => {
    const user = userEvent.setup()
    const removeMany = () => Promise.reject(new HttpError(409, 'ainda gerando'))
    await renderLibrary('/biblioteca', withQuestions({ removeMany }))
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Ano bissexto' }))
    await user.click(screen.getByRole('button', { name: 'Excluir' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir questão' }),
    )
    expect(await screen.findByText('A questão mudou de estado')).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(7)
  })

  it('limpa a seleção', async () => {
    const user = userEvent.setup()
    await renderLibrary()
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Maior de três números' }))
    expect(screen.getByRole('region', { name: 'Questões selecionadas' })).toHaveTextContent(
      '1 questão selecionada',
    )
    await user.click(screen.getByRole('button', { name: 'Limpar seleção' }))
    expect(screen.queryByRole('region', { name: 'Questões selecionadas' })).toBeNull()
  })

  it('não tem violações sérias de acessibilidade', async () => {
    const { container } = await renderLibrary()
    expect(await blockingViolations(container)).toEqual([])
  })
})
