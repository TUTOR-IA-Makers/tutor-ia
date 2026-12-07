#!/usr/bin/env node
// Builds the unpacked extension into extension/dist/.
//
//   node extension/scripts/build.mjs --site https://tutor.example.com
//   node extension/scripts/build.mjs --dev        local Vite and uvicorn only
//
// The site's domain is not in the repository (deploy/production.env holds it),
// so it is given here, the same way the deploy gets it from the environment.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildManifest, sitePatterns } from './manifest.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const dev = args.includes('--dev')
const siteIndex = args.indexOf('--site')
const site = siteIndex === -1 ? (process.env.SITE ?? '') : args[siteIndex + 1]

let patterns
try {
  patterns = sitePatterns(site, dev)
} catch (error) {
  console.error(`✗ ${error.message}`)
  console.error('  Use: --site https://<domínio do Milani>   ou   --dev')
  process.exit(1)
}

const dist = join(root, 'dist')
rmSync(dist, { recursive: true, force: true })
mkdirSync(dist, { recursive: true })
cpSync(join(root, 'src'), dist, { recursive: true })
writeFileSync(join(dist, 'manifest.json'), `${JSON.stringify(buildManifest(patterns), null, 2)}\n`)

console.log(`✓ extension built in ${dist}`)
for (const pattern of patterns) console.log(`  site: ${pattern}`)
console.log('  Load it in chrome://extensions → Developer mode → Load unpacked.')
