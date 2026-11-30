// Serviço `migrate` do Compose: aplica as migrações do Prisma e define a senha do papel do app.
// Lê DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD (dono) e DB_APP_USER, DB_APP_PASSWORD (runtime).
import { spawnSync } from "node:child_process";
import pg from "pg";

const env = (nome, padrao) => process.env[nome] || padrao;
const dono = {
  host: env("DB_HOST", "localhost"),
  port: Number(env("DB_PORT", "5432")),
  database: env("DB_NAME", "traco"),
  user: env("DB_USER", "traco"),
  password: env("DB_PASSWORD", ""),
};
const usuarioApp = env("DB_APP_USER", "traco_app");
const senhaApp = env("DB_APP_PASSWORD", "");

// A migração 0_base cria e concede privilégios a este papel; outro nome não receberia os GRANTs.
if (usuarioApp !== "traco_app") {
  console.error(`DB_APP_USER deve ser traco_app (recebido: ${usuarioApp}).`);
  process.exit(1);
}

const url = new URL("postgresql://localhost");
url.hostname = dono.host;
url.port = String(dono.port);
url.pathname = `/${dono.database}`;
url.username = dono.user;
url.password = dono.password;

const deploy = spawnSync(
  "node_modules/.bin/prisma",
  ["migrate", "deploy", "--config", "prisma/prisma.config.ts"],
  { stdio: "inherit", env: { ...process.env, DATABASE_URL: url.toString() } },
);
if (deploy.status !== 0) process.exit(deploy.status ?? 1);

if (!senhaApp) {
  console.log("DB_APP_PASSWORD vazio: senha do papel do app mantida como está.");
  process.exit(0);
}
const cliente = new pg.Client(dono);
await cliente.connect();
try {
  const { rows } = await cliente.query("SELECT format('ALTER ROLE %I PASSWORD %L', $1::text, $2::text) AS comando", [
    usuarioApp,
    senhaApp,
  ]);
  await cliente.query(rows[0].comando);
  console.log(`Senha do papel ${usuarioApp} definida.`);
} finally {
  await cliente.end();
}
