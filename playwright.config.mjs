import { defineConfig } from '@playwright/test'
import { loadDemoEnvironment } from './scripts/demo-environment.mjs'

loadDemoEnvironment()
const app = new URL(process.env.APP_ORIGIN || 'http://localhost:3000')
const local = ['localhost', '127.0.0.1'].includes(app.hostname)

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.mjs',
  timeout: 150_000,
  workers: 1,
  use: {
    baseURL: app.origin,
    browserName: 'chromium',
    screenshot: 'only-on-failure',
  },
  webServer: local ? {
    command: `npm run dev -- --hostname ${app.hostname} --port ${Number(app.port || 3000)}`,
    url: app.origin,
    env: { APP_ORIGIN: app.origin },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  } : undefined,
})
