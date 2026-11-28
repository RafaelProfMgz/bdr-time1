// Mesmos tipos aceitos no nome da branch e no título do PR (.github/scripts/check_pr.py).
export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "type-enum": [
      2,
      "always",
      ["feat", "fix", "docs", "refactor", "test", "chore", "ci", "infra", "perf"],
    ],
    // Mensagens em português começam com qualquer caixa; não forçar regra de inglês.
    "subject-case": [0],
    "body-max-line-length": [0],
  },
};
