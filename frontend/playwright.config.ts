import { defineConfig, devices } from '@playwright/test'
import { ensureE2ESecrets } from './e2e/secrets'

const PORT = 8799
const BASE_URL = `http://127.0.0.1:${PORT}`

export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: BASE_URL,
    locale: 'en-US',
    timezoneId: 'America/Montreal',
    channel: process.env.PW_CHANNEL || undefined,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'uv run --directory ../backend python -m tests.e2e_server',
    env: ensureE2ESecrets(PORT),
    url: `${BASE_URL}/healthz`,
    reuseExistingServer: false,
    timeout: 90_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
})
