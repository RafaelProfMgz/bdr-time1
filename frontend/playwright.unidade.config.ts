import { defineConfig } from "@playwright/test";

// Testes de unidade (funções puras de lib/) com o runner do Playwright, sem navegador nem servidor.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.unidade.spec.ts",
  reporter: "list",
});
