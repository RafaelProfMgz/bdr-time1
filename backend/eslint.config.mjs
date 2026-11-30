import tseslint from "typescript-eslint";

const infrastructureImports =
  "(^|/)(infra|presentation)(/|$)|^(@nestjs/|pg$|firebase-admin(/|$)|@aws-sdk/)";

export default tseslint.config(
  { ignores: ["dist/**"] },
  ...tseslint.configs.recommended,
  {
    files: ["src/modules/**/application/**/*.ts"],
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
    files: ["src/modules/**/domain/**/*.ts"],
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
