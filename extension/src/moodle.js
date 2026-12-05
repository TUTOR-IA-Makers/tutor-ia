// Everything that depends on how Moodle 4.5 builds its question import page.
//
// None of this is a public Moodle API: it is the HTML of a form, the URL of a
// page and the parameters of the file picker's upload endpoint. When the
// Aprender 3 moves to Moodle 5.x, where question banks stop belonging to the
// course and the import page is addressed by the bank's cmid, this file is
// what changes. Keeping it in one place is the point (see docs/adr/0026).
;(function (root) {
  'use strict'

  const APRENDER_ORIGIN = 'https://aprender3.unb.br'
  const SUPPORTED_RELEASE = '4.5'

  // The import page of a course's question bank in Moodle 4.x.
  const IMPORT_PATH = '/question/bank/importquestions/import.php'
  // Served by every Moodle from 4.5 on, without a login. Its first "## x.y"
  // heading is the release the site runs.
  const RELEASE_NOTES_PATH = '/UPGRADING.md'
  // Where the file picker sends a file before the form is submitted: the
  // file lands in the user's draft area, under the form's draft item id.
  const UPLOAD_PATH = '/repository/repository_ajax.php?action=upload'

  const SELECTORS = {
    // MoodleQuickForm names this hidden field after the form's class. In 4.5 the
    // class is namespaced (qbank_importquestions\form\question_import_form), so
    // the name is _qf__qbank_importquestions_form_question_import_form; older
    // releases used _qf__question_import_form. Both end the same way.
    form: 'input[name^="_qf__"][name$="question_import_form"]',
    sesskey: 'input[name="sesskey"]',
    xmlFormat: 'input[name="format"][value="xml"]',
    draftItem: 'input[name="newfile"]',
    submit: '#id_submitbutton',
  }

  const FILEPICKER_INIT = 'M.form_filepicker.init(Y,'

  function importUrl(courseId, origin = APRENDER_ORIGIN) {
    return `${origin}${IMPORT_PATH}?courseid=${courseId}`
  }

  function isImportPage(url) {
    try {
      const parsed = new URL(url)
      return parsed.origin === APRENDER_ORIGIN && parsed.pathname === IMPORT_PATH
    } catch {
      return false
    }
  }

  /** "4.5" from the release notes, or null when they say nothing usable. */
  function parseRelease(releaseNotes) {
    if (typeof releaseNotes !== 'string') return null
    const match = /^##\s+(\d+)\.(\d+)/m.exec(releaseNotes)
    return match ? `${match[1]}.${match[2]}` : null
  }

  function isSupportedRelease(release) {
    return release === SUPPORTED_RELEASE
  }

  /**
   * 'supported', 'unsupported', or 'unknown' when the release notes could not
   * be read. Unknown is its own answer because the caller treats it apart: it
   * may attach the file, but it must not submit the form by itself.
   */
  function releaseCheck(release) {
    if (release === null || release === undefined) return 'unknown'
    return isSupportedRelease(release) ? 'supported' : 'unsupported'
  }

  /**
   * The names of the parts of the import form that are missing. Empty means
   * the page looks like the one this file was written against.
   *
   * `query` is document.querySelector, injected so the check runs in tests.
   */
  function missingFormParts(query) {
    return Object.entries(SELECTORS)
      .filter(([, selector]) => !query(selector))
      .map(([name]) => name)
  }

  /** The JSON object that starts at `start`, as text, honouring strings. */
  function balancedObject(text, start) {
    let depth = 0
    let inString = false
    for (let index = start; index < text.length; index += 1) {
      const char = text[index]
      if (inString) {
        if (char === '\\') index += 1
        else if (char === '"') inString = false
      } else if (char === '"') inString = true
      else if (char === '{') depth += 1
      else if (char === '}') {
        depth -= 1
        if (depth === 0) return text.slice(start, index + 1)
      }
    }
    return null
  }

  /**
   * The file picker's options, which Moodle prints as the argument of
   * M.form_filepicker.init in an inline script. A content script cannot read
   * the page's variables, so it reads the script's text instead.
   */
  function filepickerOptions(scriptText) {
    if (typeof scriptText !== 'string') return null
    const at = scriptText.indexOf(FILEPICKER_INIT)
    if (at === -1) return null
    const start = scriptText.indexOf('{', at)
    if (start === -1) return null
    const json = balancedObject(scriptText, start)
    if (json === null) return null
    try {
      return JSON.parse(json)
    } catch {
      return null
    }
  }

  /** What the upload endpoint needs, or null if the picker cannot upload. */
  function uploadTarget(options) {
    if (!options || typeof options !== 'object') return null
    const repositories = Object.values(options.repositories ?? {})
    const upload = repositories.find((repository) => repository && repository.type === 'upload')
    if (!upload || options.itemid === undefined || !options.client_id) return null
    return {
      repoId: String(upload.id),
      itemId: String(options.itemid),
      clientId: String(options.client_id),
      contextId: options.context && options.context.id !== undefined ? String(options.context.id) : '',
      maxBytes: String(options.maxbytes ?? -1),
      areaMaxBytes: String(options.areamaxbytes ?? -1),
      acceptedTypes: Array.isArray(options.accepted_types) ? options.accepted_types.map(String) : [],
    }
  }

  /**
   * The upload request's fields other than the file, as [name, value] pairs so
   * a repeated name (accepted_types[]) survives.
   */
  function uploadFields(target, sesskey, filename) {
    const fields = [
      ['repo_id', target.repoId],
      ['itemid', target.itemId],
      ['client_id', target.clientId],
      ['ctx_id', target.contextId],
      ['sesskey', sesskey],
      ['title', filename],
      ['savepath', '/'],
      ['env', 'filepicker'],
      ['maxbytes', target.maxBytes],
      ['areamaxbytes', target.areaMaxBytes],
    ]
    for (const type of target.acceptedTypes) fields.push(['accepted_types[]', type])
    return fields
  }

  /**
   * The upload endpoint answers 200 for failures too, with an `error` field;
   * a name clash answers with `event: "fileexists"`. Only `url` + `file` is a
   * file in the draft area.
   */
  function uploadOutcome(body) {
    if (!body || typeof body !== 'object') {
      return { ok: false, message: 'O Aprender 3 respondeu ao envio do arquivo de um jeito inesperado.' }
    }
    if (typeof body.error === 'string') return { ok: false, message: body.error }
    if (body.event === 'fileexists') {
      return { ok: false, message: 'Já existe um arquivo com esse nome neste formulário. Recarregue a página e tente de novo.' }
    }
    if (typeof body.url === 'string' && typeof body.file === 'string') {
      return { ok: true, url: body.url, file: body.file, id: body.id }
    }
    return { ok: false, message: 'O Aprender 3 respondeu ao envio do arquivo de um jeito inesperado.' }
  }

  const api = {
    APRENDER_ORIGIN,
    SUPPORTED_RELEASE,
    IMPORT_PATH,
    RELEASE_NOTES_PATH,
    UPLOAD_PATH,
    SELECTORS,
    importUrl,
    isImportPage,
    parseRelease,
    isSupportedRelease,
    releaseCheck,
    missingFormParts,
    filepickerOptions,
    uploadTarget,
    uploadFields,
    uploadOutcome,
  }
  root.TutorIaMoodle = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof globalThis !== 'undefined' ? globalThis : this)
