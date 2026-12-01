import { defineConfig, devices } from "@playwright/test";

const PORTA = 3101;

export default defineConfig({
  testDir: "./capturas",
  fullyParallel: false,
  workers: 1,
  timeout: 300_000,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${PORTA}`,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    serviceWorkers: "block",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npx next start --hostname 127.0.0.1 --port ${PORTA}`,
    url: `http://127.0.0.1:${PORTA}/login`,
    reuseExistingServer: true,
    timeout: 300_000,
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_API_URL: "http://api.traco.e2e",
      NEXT_PUBLIC_FIREBASE_API_KEY: "chave-e2e",
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: "traco-e2e",
    },
  },
});
