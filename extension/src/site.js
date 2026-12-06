// Content script on the Milani web client: the bridge between the page and
// the service worker. The page cannot call chrome.runtime itself, so it posts
// a message on the window, and this script relays it.
'use strict'

;(function () {
  const protocol = globalThis.TutorIaProtocol
  const STALE =
    'A extensão Milani foi atualizada depois que esta página abriu. Recarregue a página (F5) e tente de novo.'

  document.documentElement.setAttribute(
    protocol.PRESENCE_ATTRIBUTE,
    chrome.runtime.getManifest().version,
  )

  function reply(requestId, ok, message) {
    window.postMessage(protocol.result(requestId, ok, message), window.location.origin)
  }

  window.addEventListener('message', async (event) => {
    // Only the page itself: not a frame, not another origin.
    if (event.source !== window || event.origin !== window.location.origin) return
    const request = protocol.parseSendRequest(event.data)
    if (!request) return

    // When the extension is reloaded or updated, this script stays in tabs that
    // were already open, cut off from it: chrome.runtime.id is gone, and
    // sendMessage throws at once instead of rejecting. Without this the page
    // waited for an answer that never came.
    if (!chrome.runtime?.id) {
      reply(request.requestId, false, STALE)
      return
    }
    try {
      const response = await chrome.runtime.sendMessage({ type: 'enviar', request })
      reply(request.requestId, response?.ok === true, response?.message)
    } catch (error) {
      const stale = !chrome.runtime?.id || /context invalidated/i.test(String(error?.message))
      reply(
        request.requestId,
        false,
        stale ? STALE : 'A extensão não respondeu. Recarregue a página e tente de novo.',
      )
    }
  })
})()
