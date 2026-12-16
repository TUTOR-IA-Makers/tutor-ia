import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpError } from '@/lib/http'
import { createTestQueryClient, renderInRouter } from '@/test/render'
import { withQuestions } from '@/test/services'
import { ExportDialog } from './ExportDialog'
import { APRENDER_PROTOCOL } from './aprenderExtension'
import { MOODLE_IMPORT_STEPS } from './moodleImport'

const questions = [
  {
    id: 'q-0142',
    code: '#0142',
    title: 'Ano bissexto',
    description: '',
    contentId: 'condicionais',
    difficulty: { min: 1400, max: 1600 },
    status: 'GERADA' as const,
    testCaseCount: 6,
    createdAt: '2026-11-24T12:00:00Z',
  },
]

describe('ExportDialog', () => {
  it('mostra as instruções de importação no Moodle', async () => {
    const user = userEvent.setup()
    renderInRouter(<ExportDialog open questions={questions} onClose={() => undefined} />)
    expect(screen.getByText('1 questão aprovada selecionada')).toBeInTheDocument()
    expect(screen.getByText('(Condicionais · Médio)')).toBeInTheDocument()
    await user.click(screen.getByText('Como importar no Moodle'))
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(
      expect.arrayContaining([...MOODLE_IMPORT_STEPS]),
    )
    expect(screen.getByRole('link', { name: 'Guia de importação completo' })).toHaveAttribute(
      'href',
      'https://tutor-ia-makers.github.io/tutor-ia/guides/import-into-moodle/',
    )
  })

  it('avisa quando o servidor recusa a exportação e recarrega a biblioteca', async () => {
    const user = userEvent.setup()
    const client = createTestQueryClient()
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const services = withQuestions({
      exportMoodleXml: () =>
        Promise.reject(new HttpError(409, 'Só questões aprovadas podem ser exportadas.')),
    })
    renderInRouter(<ExportDialog open questions={questions} onClose={() => undefined} />, '/', {
      services,
      client,
    })
    await user.click(screen.getByRole('button', { name: 'Baixar XML' }))
    expect(await screen.findByText(/^Outra ação alterou esta questão/)).toHaveTextContent(
      'Carregamos a versão mais recente. Confira antes de continuar.',
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['questions', 'list'] })
  })

  it('não exporta duas vezes enquanto o download está em andamento', async () => {
    const user = userEvent.setup()
    const exportMoodleXml = vi.fn(() => new Promise<never>(() => undefined))
    renderInRouter(<ExportDialog open questions={questions} onClose={() => undefined} />, '/', {
      services: withQuestions({ exportMoodleXml }),
    })
    const button = screen.getByRole('button', { name: 'Baixar XML' })
    await user.click(button)
    await waitFor(() => {
      expect(button).toBeDisabled()
    })
    await user.click(button)
    expect(exportMoodleXml).toHaveBeenCalledOnce()
  })

  it('desabilita o download sem questões', () => {
    renderInRouter(<ExportDialog open questions={[]} onClose={() => undefined} />)
    expect(screen.getByRole('button', { name: 'Baixar XML' })).toBeDisabled()
  })

  describe('com a extensão do Aprender 3', () => {
    const exported = {
      filename: 'questoes_milani.xml',
      blob: new Blob(['<?xml version="1.0"?><quiz></quiz>']),
    }
    let answer: Record<string, unknown>
    const seen: Record<string, unknown>[] = []
    const extension = (event: MessageEvent) => {
      const data = event.data as Record<string, unknown>
      if (data.source !== APRENDER_PROTOCOL.pageSource) return
      seen.push(data)
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: window.location.origin,
          data: {
            source: APRENDER_PROTOCOL.extensionSource,
            type: APRENDER_PROTOCOL.result,
            requestId: data.requestId,
            ...answer,
          },
        }),
      )
    }

    beforeEach(() => {
      answer = { ok: true }
      seen.length = 0
      document.documentElement.setAttribute(APRENDER_PROTOCOL.presenceAttribute, '0.1.0')
      window.addEventListener('message', extension)
    })

    afterEach(() => {
      document.documentElement.removeAttribute(APRENDER_PROTOCOL.presenceAttribute)
      window.removeEventListener('message', extension)
    })

    it('não oferece o envio quando a extensão não está instalada', () => {
      document.documentElement.removeAttribute(APRENDER_PROTOCOL.presenceAttribute)
      renderInRouter(<ExportDialog open questions={questions} onClose={() => undefined} />)
      expect(screen.queryByRole('button', { name: 'Enviar para o Aprender 3' })).toBeNull()
    })

    it('envia as questões ao curso informado', async () => {
      const user = userEvent.setup()
      const exportMoodleXml = vi.fn(() => Promise.resolve(exported))
      renderInRouter(<ExportDialog open questions={questions} onClose={() => undefined} />, '/', {
        services: withQuestions({ exportMoodleXml }),
      })
      await user.type(
        screen.getByLabelText('Curso no Aprender 3'),
        'https://aprender3.unb.br/course/view.php?id=4321',
      )
      await user.click(screen.getByRole('button', { name: 'Enviar para o Aprender 3' }))
      expect(
        await screen.findByText(/^Abrimos a importação do curso em outra aba/),
      ).toBeInTheDocument()
      expect(exportMoodleXml).toHaveBeenCalledWith(['q-0142'])
      expect(seen).toEqual([expect.objectContaining({ courseId: 4321 })])
    })

    it('pede o curso antes de exportar', async () => {
      const user = userEvent.setup()
      const exportMoodleXml = vi.fn(() => Promise.resolve(exported))
      renderInRouter(<ExportDialog open questions={questions} onClose={() => undefined} />, '/', {
        services: withQuestions({ exportMoodleXml }),
      })
      await user.type(screen.getByLabelText('Curso no Aprender 3'), 'meu curso')
      await user.click(screen.getByRole('button', { name: 'Enviar para o Aprender 3' }))
      expect(screen.getByRole('alert')).toHaveTextContent('Cole o link do curso')
      expect(exportMoodleXml).not.toHaveBeenCalled()
    })

    it('mostra a recusa da extensão e lembra do download', async () => {
      const user = userEvent.setup()
      answer = { ok: false, message: 'Não foi possível abrir o Aprender 3.' }
      renderInRouter(<ExportDialog open questions={questions} onClose={() => undefined} />, '/', {
        services: withQuestions({ exportMoodleXml: () => Promise.resolve(exported) }),
      })
      await user.type(screen.getByLabelText('Curso no Aprender 3'), '4321')
      await user.click(screen.getByRole('button', { name: 'Enviar para o Aprender 3' }))
      expect(await screen.findByText('O envio não foi feito')).toBeInTheDocument()
      expect(
        screen.getByText(/^Não foi possível abrir o Aprender 3\. Você ainda pode baixar o XML/),
      ).toBeInTheDocument()
    })
  })
})
