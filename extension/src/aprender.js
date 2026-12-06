// Content script on the Aprender 3 question import page. It runs only when the
// extension opened the page with an XML waiting for it; a page the teacher
// opened by hand is left alone.
//
// It attaches the file, selects the Moodle XML format and submits the form, but
// only when every step before succeeded and Moodle's own file picker accepted
// the file. Anything short of that stops with a message and the XML to
// download; Moodle's result page, listing what was imported, is the receipt.
'use strict'

;(async function () {
  const moodle = globalThis.TutorIaMoodle

  // If the page is still here this long after the submit, Moodle's own
  // validation stopped it, and the teacher has to look.
  const SUBMIT_GRACE_MS = 8000
  const VERSION_UNKNOWN =
    'mas não foi possível confirmar a versão do Aprender 3, então a extensão não importou sozinha.'

  // A failure whose message is written for the teacher.
  class Failure extends Error {}

  const onAprender = (path) => new URL(path, window.location.origin).href

  const pending = await chrome.runtime.sendMessage({ type: 'reivindicar' })
  if (!pending) return

  const banner = createBanner()
  banner.show('info', 'Milani: anexando o arquivo com as questões…')

  try {
    const release = await fetchRelease()
    const releaseCheck = moodle.releaseCheck(release)
    if (releaseCheck === 'unsupported') {
      throw new Failure(
        `Este Aprender 3 está no Moodle ${release}, e a extensão foi feita para o Moodle ${moodle.SUPPORTED_RELEASE}. ` +
          'Para não enviar nada errado, ela parou aqui.',
      )
    }

    const missing = moodle.missingFormParts((selector) => document.querySelector(selector))
    if (missing.length > 0) {
      // For whoever fixes moodle.js: which selectors did not match this page.
      console.warn('[Milani] partes do formulário não encontradas:', missing.map(
        (name) => `${name} → ${moodle.SELECTORS[name]}`,
      ))
      throw new Failure(
        'Esta página de importação não está como a extensão espera. Pode ser que você não tenha permissão ' +
          'para importar questões neste curso, ou que o Aprender 3 tenha mudado.',
      )
    }

    const target = moodle.uploadTarget(findFilepickerOptions())
    if (!target) {
      throw new Failure('Não foi possível usar o envio de arquivos desta página.')
    }

    const sesskey = document.querySelector(moodle.SELECTORS.sesskey).value
    const uploaded = await upload(target, sesskey, pending)

    const xmlFormat = document.querySelector(moodle.SELECTORS.xmlFormat)
    xmlFormat.checked = true
    xmlFormat.dispatchEvent(new Event('change', { bubbles: true }))

    const announced = await chrome.runtime.sendMessage({
      type: 'anexado',
      clientId: target.clientId,
      url: uploaded.url,
      file: uploaded.file,
      id: uploaded.id,
    })
    const submit = document.querySelector(moodle.SELECTORS.submit)
    if (!announced) {
      // Without Moodle's callback the form's required-file check still thinks
      // the field is empty and would refuse the submit. The file is in the
      // draft area, so the teacher's click works.
      showFilenameOurselves(target.clientId, uploaded.file)
      askForTheClick(submit, uploaded.file)
      return
    }
    if (releaseCheck === 'unknown') {
      // The form looks right, but nothing confirmed this is Moodle 4.5. The
      // import is not something to undo by hand, so the teacher decides.
      askForTheClick(submit, uploaded.file, VERSION_UNKNOWN)
      return
    }

    banner.show('info', `Milani: importando as questões de ${uploaded.file}…`)
    window.setTimeout(() => {
      askForTheClick(submit, uploaded.file)
    }, SUBMIT_GRACE_MS)
    // requestSubmit, not submit(): it runs Moodle's validation and sends the
    // button's own name, as a real click does.
    submit.form.requestSubmit(submit)
  } catch (error) {
    const message =
      error instanceof Failure
        ? error.message
        : 'Algo deu errado ao anexar o arquivo. Nada foi importado.'
    banner.show('erro', `Milani: ${message} Você pode baixar o XML e importar à mão.`, pending)
  }

  function askForTheClick(submit, filename, reason = 'mas a importação não começou sozinha.') {
    banner.show(
      'ok',
      `Milani: o arquivo ${filename} foi anexado e o formato Moodle XML está selecionado, ` +
        `${reason} Confira a página e clique em "Importar".`,
    )
    submit.scrollIntoView({ block: 'center' })
    submit.focus()
  }

  async function fetchRelease() {
    try {
      const response = await fetch(onAprender(moodle.RELEASE_NOTES_PATH), { credentials: 'omit' })
      if (!response.ok) return null
      return moodle.parseRelease(await response.text())
    } catch {
      // Unknown, not wrong: the form check below still has to pass.
      return null
    }
  }

  function findFilepickerOptions() {
    for (const script of document.querySelectorAll('script:not([src])')) {
      const options = moodle.filepickerOptions(script.textContent)
      if (options) return options
    }
    return null
  }

  async function upload(target, sesskey, file) {
    const body = new FormData()
    for (const [name, value] of moodle.uploadFields(target, sesskey, file.filename)) {
      body.append(name, value)
    }
    body.append('repo_upload_file', new Blob([file.xml], { type: 'text/xml' }), file.filename)

    let response
    try {
      response = await fetch(onAprender(moodle.UPLOAD_PATH), {
        method: 'POST',
        body,
        credentials: 'same-origin',
      })
    } catch {
      throw new Failure('Não foi possível falar com o Aprender 3.')
    }
    let outcome
    try {
      outcome = moodle.uploadOutcome(await response.json())
    } catch {
      outcome = moodle.uploadOutcome(null)
    }
    if (!outcome.ok) throw new Failure(`O Aprender 3 recusou o arquivo: ${outcome.message}`)
    return outcome
  }

  // Only used if Moodle's own callback was not found: the file is in the draft
  // area either way, this just tells the teacher so.
  function showFilenameOurselves(clientId, filename) {
    const label = document.querySelector(`#file_info_${CSS.escape(clientId)} .filepicker-filename`)
    if (label) label.textContent = filename
  }

  function createBanner() {
    const element = document.createElement('div')
    element.setAttribute('role', 'status')
    Object.assign(element.style, {
      position: 'sticky',
      top: '0',
      zIndex: '10000',
      padding: '12px 16px',
      font: '15px/1.4 system-ui, sans-serif',
      borderBottom: '2px solid',
    })
    document.body.prepend(element)

    const tones = {
      info: { background: '#eef4fb', color: '#123a63', borderColor: '#2b6cb0' },
      ok: { background: '#edf7ee', color: '#1b4d22', borderColor: '#2f855a' },
      erro: { background: '#fdeeee', color: '#6b1a1a', borderColor: '#c53030' },
    }

    let downloadUrl = null

    return {
      show(tone, text, file) {
        Object.assign(element.style, tones[tone])
        element.replaceChildren(document.createTextNode(text))
        if (file) {
          const link = document.createElement('a')
          if (downloadUrl) URL.revokeObjectURL(downloadUrl)
          downloadUrl = URL.createObjectURL(new Blob([file.xml], { type: 'text/xml' }))
          link.href = downloadUrl
          link.download = file.filename
          link.textContent = ` Baixar ${file.filename}`
          link.style.marginLeft = '8px'
          link.style.fontWeight = '600'
          element.append(link)
        }
      },
    }
  }
})()
