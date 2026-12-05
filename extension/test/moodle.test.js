'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const moodle = require('../src/moodle.js')

// Shaped like the inline script Moodle 4.5 prints for a filepicker element.
const FILEPICKER_SCRIPT = `
Y.use("core_filepicker", function(Y) {
M.form_filepicker.init(Y, {"maxbytes":0,"areamaxbytes":-1,"client_id":"6650c2f1a3b4e","itemid":284519073,
"accepted_types":[".xml",".txt"],"return_types":2,"context":{"id":"1234","contextlevel":50},
"env":"filepicker","elementname":"newfile",
"repositories":{"3":{"id":"3","name":"Arquivos recentes","type":"recent"},
"4":{"id":"4","name":"Enviar um arquivo \\"local\\" {com chaves}","type":"upload"}}});
});`

test('the import page of a course', () => {
  assert.equal(
    moodle.importUrl(4321),
    'https://aprender3.unb.br/question/bank/importquestions/import.php?courseid=4321',
  )
})

test('only the Aprender 3 import page counts as the import page', () => {
  assert.equal(moodle.isImportPage(moodle.importUrl(7)), true)
  assert.equal(moodle.isImportPage('https://aprender3.unb.br/course/view.php?id=7'), false)
  assert.equal(
    moodle.isImportPage('https://evil.example/question/bank/importquestions/import.php'),
    false,
  )
  assert.equal(moodle.isImportPage('not a url'), false)
})

test('the release is the first heading of the release notes', () => {
  const notes = '# Moodle Upgrade notes\n\nIntro.\n\n## 4.5.5+\n\n### core\n\n## 4.5.3\n'
  assert.equal(moodle.parseRelease(notes), '4.5')
  assert.equal(moodle.parseRelease('## 5.0.1\n'), '5.0')
  assert.equal(moodle.parseRelease('<html>not found</html>'), null)
  assert.equal(moodle.parseRelease(undefined), null)
})

test('only Moodle 4.5 is supported', () => {
  assert.equal(moodle.isSupportedRelease('4.5'), true)
  assert.equal(moodle.isSupportedRelease('5.0'), false)
  assert.equal(moodle.isSupportedRelease('4.4'), false)
  assert.equal(moodle.isSupportedRelease(null), false)
})

test('a release that could not be read is unknown, not supported', () => {
  // The submit is automatic only on a confirmed 4.5. Unknown must not pass as
  // supported, or a missing /UPGRADING.md would import with no version check.
  assert.equal(moodle.releaseCheck('4.5'), 'supported')
  assert.equal(moodle.releaseCheck('5.0'), 'unsupported')
  assert.equal(moodle.releaseCheck(null), 'unknown')
})

test('the form marker matches the namespaced class of Moodle 4.5 and the old name', () => {
  // On the Aprender 3 (4.5.5+) the old exact name did not match, and every
  // import stopped at "Esta página de importação não está como a extensão espera".
  const pattern = /^_qf__.*question_import_form$/
  assert.match('_qf__qbank_importquestions_form_question_import_form', pattern)
  assert.match('_qf__question_import_form', pattern)
  assert.equal(
    moodle.SELECTORS.form,
    'input[name^="_qf__"][name$="question_import_form"]',
  )
})

test('the form check names every part that is missing', () => {
  const present = new Set([moodle.SELECTORS.form, moodle.SELECTORS.sesskey])
  const query = (selector) => (present.has(selector) ? {} : null)
  assert.deepEqual(moodle.missingFormParts(query), ['xmlFormat', 'draftItem', 'submit'])
  assert.deepEqual(
    moodle.missingFormParts(() => ({})),
    [],
  )
})

test('the file picker options are read from the inline script, braces in strings included', () => {
  const options = moodle.filepickerOptions(FILEPICKER_SCRIPT)
  assert.equal(options.client_id, '6650c2f1a3b4e')
  assert.equal(options.repositories['4'].name, 'Enviar um arquivo "local" {com chaves}')
})

test('a script without a file picker has no options', () => {
  assert.equal(moodle.filepickerOptions('M.cfg = {"wwwroot":"x"};'), null)
  assert.equal(moodle.filepickerOptions('M.form_filepicker.init(Y, {"unterminated":'), null)
  assert.equal(moodle.filepickerOptions(null), null)
})

test('the upload goes to the upload repository, into the form draft item', () => {
  const target = moodle.uploadTarget(moodle.filepickerOptions(FILEPICKER_SCRIPT))
  assert.deepEqual(target, {
    repoId: '4',
    itemId: '284519073',
    clientId: '6650c2f1a3b4e',
    contextId: '1234',
    maxBytes: '0',
    areaMaxBytes: '-1',
    acceptedTypes: ['.xml', '.txt'],
  })
})

test('no upload repository means no upload', () => {
  const options = { client_id: 'c', itemid: 1, repositories: { 3: { id: '3', type: 'recent' } } }
  assert.equal(moodle.uploadTarget(options), null)
  assert.equal(moodle.uploadTarget(null), null)
})

test('the upload fields carry the session key and repeat the accepted types', () => {
  const target = moodle.uploadTarget(moodle.filepickerOptions(FILEPICKER_SCRIPT))
  const fields = moodle.uploadFields(target, 'Sk3y', 'questoes_milani.xml')
  assert.deepEqual(fields.slice(0, 6), [
    ['repo_id', '4'],
    ['itemid', '284519073'],
    ['client_id', '6650c2f1a3b4e'],
    ['ctx_id', '1234'],
    ['sesskey', 'Sk3y'],
    ['title', 'questoes_milani.xml'],
  ])
  assert.deepEqual(
    fields.filter(([name]) => name === 'accepted_types[]').map(([, value]) => value),
    ['.xml', '.txt'],
  )
})

test('the upload outcome tells a stored file from a refusal', () => {
  assert.deepEqual(
    moodle.uploadOutcome({ url: 'https://a/draftfile.php/1/q.xml', file: 'q.xml', id: 9 }),
    { ok: true, url: 'https://a/draftfile.php/1/q.xml', file: 'q.xml', id: 9 },
  )
  assert.deepEqual(moodle.uploadOutcome({ error: 'Tipo de arquivo não aceito' }), {
    ok: false,
    message: 'Tipo de arquivo não aceito',
  })
  assert.equal(moodle.uploadOutcome({ event: 'fileexists' }).ok, false)
  assert.equal(moodle.uploadOutcome({}).ok, false)
  assert.equal(moodle.uploadOutcome(null).ok, false)
})
