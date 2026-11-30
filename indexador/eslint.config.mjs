import tseslint from "typescript-eslint";

const infrastructureImports = "(^|/)infra(/|$)|^pg$";

export default tseslint.config(
  { ignores: ["dist/**"] },
  ...tseslint.configs.recommended,
  {
    files: ["src/application/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{
          regex: infrastructureImports,
          message: "A aplicação declara portas para as dependências externas.",
        }],
      }],
    },
  },
  {
    files: ["src/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{
          regex: infrastructureImports + "|(^|/)application(/|$)",
          message: "O domínio concentra as regras de negócio e deve ser independente das demais camadas.",
        }],
      }],
    },
  },
);
