import { defineConfig, devices } from '@playwright/test'

/**
 * SC-2: the weekly fault drill against the LIVE site (`e2e/drill/live-faults.drill.ts`), run by
 * `.github/workflows/fault-drill.yml`. A config of its own, so the deploy-gating suite
 * (`playwright.config.ts`) never reaches production and this one never starts a local server.
 *
 * `DRILL_ORIGIN` points it at a local build to prove it before a deploy; see the spec's header.
 */
const ORIGIN = process.env.DRILL_ORIGIN ?? 'https://wear-run.com'

export default defineConfig({
  testDir: './e2e/drill',
  testMatch: /\.drill\.ts$/,
  // The live page over a runner's connection, drawn in software 3D: the same 120 s the local
  // `webgl` project measured it needs (playwright.config.ts).
  timeout: 180_000,
  expect: { timeout: 15_000 },
  // One retry: a single dropped connection from a runner is not a broken site. A real
  // regression fails both attempts, and Playwright reports a pass-on-retry as flaky.
  retries: 1,
  workers: 1,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: ORIGIN,
    // Software WebGL, as the local `webgl` project uses (playwright.config.ts has the measurements).
    launchOptions: {
      args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'],
    },
  },
})
