// The messages the web client and the extension exchange through
// window.postMessage. The web client keeps its own copy of these strings in
// frontend/src/features/library/aprenderExtension.ts; a test on each side pins
// them, so a rename on one side fails a test instead of failing silently.
//
// Loaded as a classic script (content scripts and importScripts cannot load
// modules), so it publishes one global, and also exports it for node --test.
;(function (root) {
  'use strict'

  const PAGE_SOURCE = 'tutor-ia-web'
  const EXTENSION_SOURCE = 'tutor-ia-extensao'
  const SEND = 'aprender:enviar'
  const RESULT = 'aprender:resultado'
  // The attribute the web client reads to know the extension is installed. The
  // DOM is the only thing a content script shares with the page's own scripts.
  const PRESENCE_ATTRIBUTE = 'data-tutor-ia-aprender'

  // An export of a few dozen questions is tens of kilobytes. The cap only
  // stops a page from pushing something absurd through the extension.
  const MAX_XML_LENGTH = 5 * 1024 * 1024
  const FILENAME = /^[\w.-]{1,100}\.xml$/
  const REQUEST_ID = /^[\w-]{1,64}$/

  /** A Moodle course id: a positive integer, given as a number or as digits. */
  function parseCourseId(value) {
    const text = typeof value === 'number' ? String(value) : value
    if (typeof text !== 'string' || !/^[1-9]\d{0,9}$/.test(text)) return null
    return Number(text)
  }

  /**
   * The web client's request, or null when `data` is anything else.
   *
   * The page is not trusted to be well-formed: every message on the window
   * reaches the listener, including ones other scripts post.
   */
  function parseSendRequest(data) {
    if (data === null || typeof data !== 'object') return null
    if (data.source !== PAGE_SOURCE || data.type !== SEND) return null
    return parseSendPayload(data)
  }

  /**
   * What the request carries, without the window envelope. The content script
   * relays this to the service worker, which checks it again with this same
   * function: the content script is ours, the page behind it is not.
   */
  function parseSendPayload(data) {
    if (data === null || typeof data !== 'object') return null
    const courseId = parseCourseId(data.courseId)
    if (courseId === null) return null
    if (typeof data.requestId !== 'string' || !REQUEST_ID.test(data.requestId)) return null
    if (typeof data.filename !== 'string' || !FILENAME.test(data.filename)) return null
    if (typeof data.xml !== 'string' || data.xml.length > MAX_XML_LENGTH) return null
    if (!data.xml.trimStart().startsWith('<?xml')) return null
    return { requestId: data.requestId, courseId, filename: data.filename, xml: data.xml }
  }

  function result(requestId, ok, message) {
    return { source: EXTENSION_SOURCE, type: RESULT, requestId, ok, message }
  }

  const api = {
    PAGE_SOURCE,
    EXTENSION_SOURCE,
    SEND,
    RESULT,
    PRESENCE_ATTRIBUTE,
    MAX_XML_LENGTH,
    parseCourseId,
    parseSendRequest,
    parseSendPayload,
    result,
  }
  root.TutorIaProtocol = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof globalThis !== 'undefined' ? globalThis : this)
