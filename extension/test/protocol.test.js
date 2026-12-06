'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const protocol = require('../src/protocol.js')

const XML = '<?xml version="1.0" encoding="UTF-8"?>\n<quiz></quiz>\n'

function request(overrides = {}) {
  return {
    source: 'tutor-ia-web',
    type: 'aprender:enviar',
    requestId: 'r-1',
    courseId: 4321,
    filename: 'questoes_milani.xml',
    xml: XML,
    ...overrides,
  }
}

test('the strings the web client uses are pinned', () => {
  // frontend/src/features/library/aprenderExtension.ts has the same values.
  assert.equal(protocol.PAGE_SOURCE, 'tutor-ia-web')
  assert.equal(protocol.EXTENSION_SOURCE, 'tutor-ia-extensao')
  assert.equal(protocol.SEND, 'aprender:enviar')
  assert.equal(protocol.RESULT, 'aprender:resultado')
  assert.equal(protocol.PRESENCE_ATTRIBUTE, 'data-tutor-ia-aprender')
})

test('a well-formed request is accepted, with the course id as a number', () => {
  assert.deepEqual(protocol.parseSendRequest(request({ courseId: '4321' })), {
    requestId: 'r-1',
    courseId: 4321,
    filename: 'questoes_milani.xml',
    xml: XML,
  })
})

test('what the content script relays passes the service worker check', () => {
  // The service worker sees the payload without the window envelope. Checking
  // it with the envelope rule refused every request ("Pedido inválido.").
  const relayed = protocol.parseSendRequest(request())
  assert.deepEqual(protocol.parseSendPayload(relayed), relayed)
})

test('the service worker check refuses a bad payload too', () => {
  assert.equal(protocol.parseSendPayload({ ...request(), courseId: 0 }), null)
  assert.equal(protocol.parseSendPayload(null), null)
})

test('anything else on the window is ignored', () => {
  assert.equal(protocol.parseSendRequest(null), null)
  assert.equal(protocol.parseSendRequest('aprender:enviar'), null)
  assert.equal(protocol.parseSendRequest(request({ source: 'react-devtools' })), null)
  assert.equal(protocol.parseSendRequest(request({ type: 'aprender:resultado' })), null)
})

test('a course id is a positive integer', () => {
  for (const courseId of [0, -3, 1.5, '12a', '', '007', 'https://aprender3.unb.br', null]) {
    assert.equal(protocol.parseSendRequest(request({ courseId })), null, String(courseId))
  }
})

test('the file name cannot carry a path', () => {
  for (const filename of ['../x.xml', 'a/b.xml', 'q.html', '', 'q.xml\n']) {
    assert.equal(protocol.parseSendRequest(request({ filename })), null, filename)
  }
})

test('the content must be an XML document of bounded size', () => {
  assert.equal(protocol.parseSendRequest(request({ xml: '<html></html>' })), null)
  assert.equal(protocol.parseSendRequest(request({ xml: 42 })), null)
  const huge = `<?xml version="1.0"?>${'x'.repeat(protocol.MAX_XML_LENGTH)}`
  assert.equal(protocol.parseSendRequest(request({ xml: huge })), null)
})

test('the request id is required and short', () => {
  assert.equal(protocol.parseSendRequest(request({ requestId: undefined })), null)
  assert.equal(protocol.parseSendRequest(request({ requestId: 'x'.repeat(65) })), null)
})

test('the result names its request', () => {
  assert.deepEqual(protocol.result('r-1', false, 'Pedido inválido.'), {
    source: 'tutor-ia-extensao',
    type: 'aprender:resultado',
    requestId: 'r-1',
    ok: false,
    message: 'Pedido inválido.',
  })
})
