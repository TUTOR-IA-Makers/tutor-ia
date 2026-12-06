// The extension's manifest, built rather than committed, because one of its
// match patterns is the site's domain. Permissions are the minimum the flow
// needs; widening them is a change to review, not a convenience.
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { APRENDER_ORIGIN, IMPORT_PATH } = require('../src/moodle.js')

export const VERSION = '0.2.0'

const ICONS = Object.fromEntries([16, 32, 48, 128].map((size) => [size, `icons/icon-${size}.png`]))

const DEV_PATTERNS = [
  'http://127.0.0.1:5173/*',
  'http://localhost:5173/*',
  'http://127.0.0.1:8000/*',
  'http://localhost:8000/*',
]

/** Match patterns for the Milani web client: the given https site, or local dev. */
export function sitePatterns(site, dev) {
  if (dev) return DEV_PATTERNS
  let url
  try {
    url = new URL(site)
  } catch {
    throw new Error('the site must be a URL such as https://tutor.example.com')
  }
  if (url.protocol !== 'https:') throw new Error('the site must use https')
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error('give only the origin, without a path')
  }
  return [`${url.origin}/*`]
}

export function buildManifest(patterns) {
  return {
    manifest_version: 3,
    name: 'Milani — Enviar ao Aprender 3',
    version: VERSION,
    description:
      'Importa no banco de questões de um curso do Aprender 3 as questões aprovadas no Milani.',
    // The Milani logo, rendered from frontend/public/favicon.svg.
    icons: ICONS,
    // storage: the XML waits in session (memory) storage for its tab.
    // scripting: one call to Moodle's own file picker callback on the import page.
    permissions: ['storage', 'scripting'],
    host_permissions: [`${APRENDER_ORIGIN}${IMPORT_PATH}*`],
    background: { service_worker: 'background.js' },
    content_scripts: [
      {
        matches: patterns,
        js: ['protocol.js', 'site.js'],
        run_at: 'document_end',
      },
      {
        matches: [`${APRENDER_ORIGIN}${IMPORT_PATH}*`],
        js: ['protocol.js', 'moodle.js', 'aprender.js'],
        run_at: 'document_idle',
      },
    ],
  }
}
