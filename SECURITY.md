# Política de segurança

Este repositório é **público**. Ele não pode conter segredos, documentos da BDR, preços nem dados de clientes.

## Versões suportadas

Projeto de hackathon: só a branch `main` recebe correções.

## Como reportar uma vulnerabilidade

Não abra issue pública. Use **Security → Report a vulnerability** neste repositório (GitHub Private Vulnerability Reporting) ou fale direto com os mantenedores no grupo do time. Respondemos em até 24 horas durante o evento.

## Vazou um segredo? Faça nesta ordem

1. **Revogue ou troque a credencial imediatamente** (AWS IAM, GitHub, Vercel, banco). Apagar o commit não basta: o histórico e os forks continuam com o valor.
2. Avise o time no grupo.
3. Remova o segredo do código e passe a ler de variável de ambiente ou do AWS Secrets Manager.
4. Abra um PR `fix(security): ...` descrevendo o que vazou, quando, e o que foi revogado (sem colar o valor).

## Proteções ativas

| Camada | Ferramenta | Quando roda |
|---|---|---|
| Local, no `git commit` | secretlint (todos) + gitleaks (se instalado) nos arquivos do commit | `.husky/pre-commit` |
| Local, no `git commit` | Bloqueio de `.env`, `*.pem`, `*.key`, `*.tfstate`, `terraform.tfvars`, `backend.hcl` | `.husky/pre-commit` |
| CI, em todo PR | secretlint nos arquivos + gitleaks em todo o histórico + bloqueio de arquivos sensíveis | job **Segurança** |
| GitHub | Secret scanning e push protection | Settings → Advanced Security |

O push protection do GitHub recusa o `git push` quando detecta um token conhecido (AWS, GitHub, Stripe etc.). Se ele bloquear, **não** use a opção de liberar o push: remova o segredo do commit (`git reset --soft HEAD~1`, corrija e commite de novo).

## Boas práticas do projeto

- Configuração só por variável de ambiente; valores locais em `.env` (ignorado pelo Git). Versione apenas `.env.example`.
- Na AWS, segredos ficam no Secrets Manager e são injetados nas tarefas ECS; a senha do RDS é gerenciada pelo próprio RDS.
- Documentos da BDR ficam em S3 privado e são abertos por URL assinada de curta duração.
- Credenciais da AWS ficam no perfil da AWS CLI (`aws configure sso`), nunca em arquivo do repositório.
