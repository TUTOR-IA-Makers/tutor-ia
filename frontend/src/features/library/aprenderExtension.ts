// The web client's side of the bridge to the Aprender 3 browser extension
// (extension/, docs/adr/0026). The page cannot reach the extension directly:
// it posts a message on its own window, the extension's content script relays
// it, and the answer comes back the same way.
//
// The strings are a copy of extension/src/protocol.js. A test on each side
// pins them, so renaming one without the other fails a test.
import type { ExportedFile } from '@/services'

export const APRENDER_PROTOCOL = {
  pageSource: 'tutor-ia-web',
  extensionSource: 'tutor-ia-extensao',
  send: 'aprender:enviar',
  result: 'aprender:resultado',
  presenceAttribute: 'data-tutor-ia-aprender',
} as const

const APRENDER_HOST = 'aprender3.unb.br'
const DEFAULT_TIMEOUT_MS = 15_000

export class AprenderExtensionError extends Error {}

/** The extension marks the page it runs on; nothing else tells the page it exists. */
export function isAprenderExtensionInstalled(root: Element = document.documentElement): boolean {
  return root.hasAttribute(APRENDER_PROTOCOL.presenceAttribute)
}

/**
 * The course id from what the teacher pasted: the course's address on the
 * Aprender 3 (…/course/view.php?id=123), or just the number.
 */
export function parseCourseId(input: string): number | null {
  const text = input.trim()
  if (/^[1-9]\d{0,9}$/.test(text)) return Number(text)
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (url.hostname !== APRENDER_HOST) return null
  const id = url.searchParams.get(url.pathname.endsWith('/course/view.php') ? 'id' : 'courseid')
  return id !== null && /^[1-9]\d{0,9}$/.test(id) ? Number(id) : null
}

interface ExtensionResult {
  source: string
  type: string
  requestId: string
  ok: boolean
  message?: string
}

function isResultFor(data: unknown, requestId: string): data is ExtensionResult {
  if (data === null || typeof data !== 'object') return false
  const candidate = data as Partial<ExtensionResult>
  return (
    candidate.source === APRENDER_PROTOCOL.extensionSource &&
    candidate.type === APRENDER_PROTOCOL.result &&
    candidate.requestId === requestId
  )
}

export interface SendToAprenderOptions {
  win?: Window
  timeoutMs?: number
}

/**
 * Hands the exported file to the extension, which opens the course's import
 * page, attaches the file and submits the import. Resolves once the extension
 * has opened the page; what happens there is reported on that page.
 */
export async function sendToAprender(
  { courseId, file }: { courseId: number; file: ExportedFile },
  { win = window, timeoutMs = DEFAULT_TIMEOUT_MS }: SendToAprenderOptions = {},
): Promise<void> {
  const xml = await file.blob.text()
  const requestId = win.crypto.randomUUID()
  const origin = win.location.origin

  return new Promise<void>((resolve, reject) => {
    const finish = (outcome: () => void) => {
      win.clearTimeout(timer)
      win.removeEventListener('message', onMessage)
      outcome()
    }
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || !isResultFor(event.data, requestId)) return
      const { ok, message } = event.data
      finish(() => {
        if (ok) resolve()
        else reject(new AprenderExtensionError(message ?? 'A extensão recusou o envio.'))
      })
    }
    const timer = win.setTimeout(() => {
      finish(() => {
        reject(
          new AprenderExtensionError(
            'A extensão não respondeu. Confira se ela está ativa e recarregue a página.',
          ),
        )
      })
    }, timeoutMs)

    win.addEventListener('message', onMessage)
    win.postMessage(
      {
        source: APRENDER_PROTOCOL.pageSource,
        type: APRENDER_PROTOCOL.send,
        requestId,
        courseId,
        filename: file.filename,
        xml,
      },
      origin,
    )
  })
}
