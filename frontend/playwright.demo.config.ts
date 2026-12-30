import { defineConfig, devices } from '@playwright/test'

// Records the demonstration video (issue #77), not a test: kept apart from
// playwright.config.ts so `npm run test:e2e` and CI never run it. The mock data
// make every take identical; scripts/record-demo.sh turns the take into the
// file the landing page plays.
const BASE_URL = 'http://127.0.0.1:4173'
const SIZE = { width: 1280, height: 720 }

export default defineConfig({
  testDir: './tests/demo',
  testMatch: '**/*.demo.ts',
  outputDir: './test-results/demo',
  workers: 1,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: BASE_URL,
    viewport: SIZE,
    video: { mode: 'on', size: SIZE },
    // The pointer drawn for the viewer is a script added to the page; the
    // build's CSP would refuse it, and this is a recording, not a check of it.
    bypassCSP: true,
  },
  webServer: {
    command: 'npm run build && npm run preview',
    env: { VITE_PUBLIC_API_MODE: 'mock' },
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
