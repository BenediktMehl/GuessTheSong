import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  timeout: 95000,
  expect: { timeout: 30000 },
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:5174/GuessTheSong/',
    viewport: { width: 375, height: 720 },
    hasTouch: true,
    trace: 'retain-on-failure',
  },
  projects: ['chromium', 'firefox', 'webkit'].map((name) => ({
    name,
    use: {
      launchOptions: {
        executablePath:
          name === 'webkit'
            ? process.env.WEBKIT_BIN
            : name === 'chromium'
              ? process.env.CHROMIUM_BIN
              : undefined,
      },
      browserName: name as 'chromium' | 'firefox' | 'webkit',
    },
  })),
  webServer: [
    { command: '../node_modules/.bin/peerjs --host 127.0.0.1 --port 9010', port: 9010 },
    {
      command:
        'cd ../frontend && PAGES_BASE=/GuessTheSong/ SPOTIFY_CLIENT_ID=test VITE_TEST_SIGNAL=local npm run build && PAGES_BASE=/GuessTheSong/ npm run preview -- --host 127.0.0.1 --port 5174 --strictPort',
      url: 'http://127.0.0.1:5174/GuessTheSong/',
    },
  ],
});
