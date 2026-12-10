import {
  APRENDER_PROTOCOL,
  AprenderExtensionError,
  isAprenderExtensionInstalled,
  parseCourseId,
  sendToAprender,
} from './aprenderExtension'

const file = {
  filename: 'questoes_milani.xml',
  blob: new Blob(['<?xml version="1.0"?><quiz></quiz>'], { type: 'application/xml' }),
}

/** Plays the extension's content script: answers every request it sees. */
function fakeExtension(answer: (request: Record<string, unknown>) => Record<string, unknown>) {
  const seen: Record<string, unknown>[] = []
  const listener = (event: MessageEvent) => {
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
          ...answer(data),
        },
      }),
    )
  }
  window.addEventListener('message', listener)
  return {
    seen,
    remove: () => {
      window.removeEventListener('message', listener)
    },
  }
}

describe('aprenderExtension', () => {
  it('fixa os textos do protocolo, iguais aos de extension/src/protocol.js', () => {
    expect(APRENDER_PROTOCOL).toEqual({
      pageSource: 'tutor-ia-web',
      extensionSource: 'tutor-ia-extensao',
      send: 'aprender:enviar',
      result: 'aprender:resultado',
      presenceAttribute: 'data-tutor-ia-aprender',
    })
  })

  it('sabe que a extensão está instalada pela marca no documento', () => {
    const root = document.createElement('html')
    expect(isAprenderExtensionInstalled(root)).toBe(false)
    root.setAttribute('data-tutor-ia-aprender', '0.1.0')
    expect(isAprenderExtensionInstalled(root)).toBe(true)
  })

  it.each([
    ['4321', 4321],
    ['  4321 ', 4321],
    ['https://aprender3.unb.br/course/view.php?id=4321', 4321],
    ['https://aprender3.unb.br/course/view.php?id=4321&section=2', 4321],
    ['https://aprender3.unb.br/question/bank/importquestions/import.php?courseid=77', 77],
    ['https://outro.moodle.br/course/view.php?id=4321', null],
    ['https://aprender3.unb.br/user/profile.php?id=4321', null],
    ['https://aprender3.unb.br/course/view.php?id=abc', null],
    ['0', null],
    ['curso de C', null],
    ['', null],
  ])('lê o curso em %j', (input, expected) => {
    expect(parseCourseId(input)).toBe(expected)
  })

  it('envia o XML e o curso, e resolve quando a extensão confirma', async () => {
    const extension = fakeExtension(() => ({ ok: true }))
    await sendToAprender({ courseId: 4321, file })
    extension.remove()
    expect(extension.seen).toEqual([
      expect.objectContaining({
        type: 'aprender:enviar',
        courseId: 4321,
        filename: 'questoes_milani.xml',
        xml: '<?xml version="1.0"?><quiz></quiz>',
      }),
    ])
    expect(extension.seen[0]?.requestId).toMatch(/^[\w-]+$/)
  })

  it('rejeita com a mensagem da extensão quando ela recusa', async () => {
    const extension = fakeExtension(() => ({ ok: false, message: 'Pedido inválido.' }))
    await expect(sendToAprender({ courseId: 4321, file })).rejects.toEqual(
      new AprenderExtensionError('Pedido inválido.'),
    )
    extension.remove()
  })

  it('ignora respostas de outro pedido', async () => {
    const extension = fakeExtension(() => ({ ok: true, requestId: 'outro' }))
    await expect(sendToAprender({ courseId: 4321, file }, { timeoutMs: 20 })).rejects.toThrow(
      'A extensão não respondeu',
    )
    extension.remove()
  })
})
