import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { defineConfig } from '@playwright/test';

// Uses the browser in $CHROMIUM when set, otherwise the one Playwright manages.
const cached = `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const executablePath = process.env.CHROMIUM ?? (existsSync(cached) ? cached : undefined);

export default defineConfig({
  testDir: 'tests/e2e', timeout: 60_000, workers: 4, fullyParallel: true, reporter: 'list',
  use: {
    baseURL: 'http://localhost:4180/sunthief/', viewport: { width: 1280, height: 720 }, trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { executablePath, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] },
  },
  // Served under a sub-path, the way GitHub Pages serves a project site.
  webServer: { command: `"${process.execPath}" tools/serve.mjs 4180 /sunthief/`, url: 'http://localhost:4180/sunthief/', reuseExistingServer: true },
});
