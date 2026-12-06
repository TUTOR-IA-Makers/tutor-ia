// The service worker: opens the Aprender 3 import page for the chosen course
// and hands that tab, and only that tab, the XML the teacher sent.
//
// The XML waits in chrome.storage.session, keyed by tab id. Session storage is
// memory only and, by default, out of reach of content scripts, so nothing
// the teacher exported is written to disk or readable by another page.
'use strict'

importScripts('protocol.js', 'moodle.js')

const { parseSendPayload } = self.TutorIaProtocol
const { importUrl, isImportPage } = self.TutorIaMoodle

const pendingKey = (tabId) => `pendente:${tabId}`

async function openImportPage(request) {
  // The tab exists before the page loads, so the XML is stored under its id
  // before the content script on the import page can ask for it.
  const tab = await chrome.tabs.create({ url: 'about:blank' })
  await chrome.storage.session.set({
    [pendingKey(tab.id)]: { filename: request.filename, xml: request.xml },
  })
  await chrome.tabs.update(tab.id, { url: importUrl(request.courseId) })
}

async function claim(tabId) {
  const key = pendingKey(tabId)
  const stored = await chrome.storage.session.get(key)
  // Handed over once: a reload of the import page does not upload again.
  await chrome.storage.session.remove(key)
  return stored[key] ?? null
}

// Runs in the page's own world, where Moodle's scripts live. The callback is
// what the file picker calls after its own upload: it shows the file's name and
// marks the field as filled, which the form's required-field check reads.
function announceUpload(params) {
  const picker = globalThis.M && globalThis.M.form_filepicker
  if (!picker || typeof picker.callback !== 'function') return false
  picker.callback(params)
  return true
}

async function attach(tabId, message) {
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    func: announceUpload,
    args: [
      { client_id: message.clientId, url: message.url, file: message.file, id: message.id },
    ],
  })
  return injection?.result === true
}

function fromOurContentScript(sender) {
  return sender.id === chrome.runtime.id && sender.tab?.id !== undefined
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!fromOurContentScript(sender) || !message || typeof message !== 'object') return false

  if (message.type === 'enviar') {
    // Validated again here: the content script is ours, the page behind it is not.
    const request = parseSendPayload(message.request)
    if (!request) {
      sendResponse({ ok: false, message: 'Pedido inválido.' })
      return false
    }
    openImportPage(request).then(
      () => sendResponse({ ok: true }),
      () => sendResponse({ ok: false, message: 'Não foi possível abrir o Aprender 3.' }),
    )
    return true
  }

  if (!isImportPage(sender.tab.url ?? '')) return false

  if (message.type === 'reivindicar') {
    claim(sender.tab.id).then(sendResponse, () => sendResponse(null))
    return true
  }
  if (message.type === 'anexado') {
    attach(sender.tab.id, message).then(sendResponse, () => sendResponse(false))
    return true
  }
  return false
})

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(pendingKey(tabId))
})
