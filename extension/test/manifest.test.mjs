import test from 'node:test'
import assert from 'node:assert/strict'
import { buildManifest, sitePatterns } from '../scripts/manifest.mjs'

test('the site is an https origin', () => {
  assert.deepEqual(sitePatterns('https://tutor.example.com', false), ['https://tutor.example.com/*'])
  assert.deepEqual(sitePatterns('https://tutor.example.com/', false), ['https://tutor.example.com/*'])
  assert.throws(() => sitePatterns('http://tutor.example.com', false), /https/)
  assert.throws(() => sitePatterns('https://tutor.example.com/app', false), /origin/)
  assert.throws(() => sitePatterns('', false), /URL/)
})

test('the dev build matches only local servers', () => {
  for (const pattern of sitePatterns('', true)) {
    assert.match(pattern, /^http:\/\/(127\.0\.0\.1|localhost):\d+\/\*$/)
  }
})

test('the extension carries the Milani name and logo', async () => {
  const { existsSync } = await import('node:fs')
  const manifest = buildManifest(['https://tutor.example.com/*'])
  assert.match(manifest.name, /^Milani/)
  for (const path of Object.values(manifest.icons)) {
    assert.ok(existsSync(new URL(`../src/${path}`, import.meta.url)), path)
  }
})

test('permissions stay the minimum the flow needs', () => {
  const manifest = buildManifest(['https://tutor.example.com/*'])
  assert.equal(manifest.manifest_version, 3)
  assert.deepEqual(manifest.permissions, ['storage', 'scripting'])
  assert.deepEqual(manifest.host_permissions, [
    'https://aprender3.unb.br/question/bank/importquestions/import.php*',
  ])
  const matches = manifest.content_scripts.flatMap((script) => script.matches)
  assert.deepEqual(matches, [
    'https://tutor.example.com/*',
    'https://aprender3.unb.br/question/bank/importquestions/import.php*',
  ])
})
