import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const base = process.env.TRACO_INTEGRATION_URL;
const auth = process.env.TRACO_EMULATOR_URL;
const run = randomUUID();
const senhaEmulador = `Emu-${run}`;

type Perfil = { usuario: { id: string; email: string }; empresas: { id: string; grupo: string }[] };

async function tokenFirebase(email: string, operacao = "signUp") {
  const response = await fetch(`${auth}/identitytoolkit.googleapis.com/v1/accounts:${operacao}?key=local`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: senhaEmulador, returnSecureToken: true }),
  });
  assert.equal(response.status, 200);
  return { Authorization: `Bearer ${(await response.json()).idToken}` };
}

async function api<T = unknown>(path: string, status: number, headers: Record<string, string> = {}, body?: object) {
  const response = await fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: { ...headers, ...(body && { "Content-Type": "application/json" }) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();
  assert.equal(response.status, status, `${path}: ${JSON.stringify(result)}`);
  return result as T;
}

test("Firebase e PostgreSQL reais isolam empresas, vínculos e permissões", { skip: !base || !auth }, async (t) => {
  assert.match(base!, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  assert.match(auth!, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = new URL(auth!).host;
  const firebase = initializeApp({ projectId: "demo-traco" }, "teste-empresa");
  t.after(() => deleteApp(firebase));
  const email = (label: string) => `${label}-${run}@example.test`;
  const adminA = await tokenFirebase(email("admin-a"));
  const adminB = await tokenFirebase(email("admin-b"));

  assert.deepEqual(await api("/auth/me", 401), { detail: "Não autenticado" });
  assert.equal((await api<unknown[]>("/planos", 200)).length > 0, true);
  const primeiro = await api<Perfil>("/auth/me", 200, adminA);
  assert.deepEqual(primeiro.empresas, []);
  await api("/empresas/ativa", 403, adminA);
  await api("/empresas", 422, adminA, {});
  const empresaA = await api<{ id: string }>("/empresas", 201, adminA, { nome: "Fixture Nest A" });
  const empresaB = await api<{ id: string }>("/empresas", 201, adminB, { nome: "Fixture Nest B" });
  const empresaAHeader = { "X-Empresa-Id": empresaA.id };
  assert.equal((await api<{ id: string }>("/empresas/ativa", 200, adminB)).id, empresaB.id);

  assert.equal((await api<{ id: string }>("/empresas/ativa", 200, adminA)).id, empresaA.id);
  await api("/empresas/ativa", 422, { ...adminA, "X-Empresa-Id": "invalido" });
  await api("/empresas/ativa", 403, { ...adminB, ...empresaAHeader });
  await api("/membros", 403, { ...adminB, ...empresaAHeader });

  const convidado = await api<{ id: string; ativo: boolean; grupo: string }>(
    "/membros", 201, adminA, { email: email("engenheiro"), grupo: "engenheiro" },
  );
  assert.equal(convidado.grupo, "engenheiro");
  assert.equal(convidado.ativo, true);
  await api("/membros", 409, adminA, { email: email("engenheiro"), grupo: "engenheiro" });

  await getAuth(firebase).createUser({ email: email("engenheiro-verificado"),
    password: senhaEmulador, emailVerified: true });
  const engenheiro = await tokenFirebase(email("engenheiro-verificado"), "signInWithPassword");
  const vagas = await Promise.all(["engenheiro-verificado", "convite-concorrente"].map((label) =>
    fetch(`${base}/membros`, {
      method: "POST", headers: { ...adminA, "Content-Type": "application/json" },
      body: JSON.stringify({ email: email(label), grupo: "engenheiro" }),
      signal: AbortSignal.timeout(10000),
    }),
  ));
  assert.deepEqual(vagas.map((resposta) => resposta.status).sort(), [201, 409]);
  await Promise.all(vagas.map((resposta) => resposta.body?.cancel()));
  await api("/membros", 403, { ...engenheiro, ...empresaAHeader });
  await api("/membros", 201, adminB, { email: email("engenheiro-verificado"), grupo: "engenheiro" });
  await api("/empresas/ativa", 200, { ...engenheiro, "X-Empresa-Id": empresaB.id });
  assert.deepEqual(await api("/membros", 403, { ...engenheiro, "X-Empresa-Id": empresaB.id }), { detail: "Sem permissão" });

  const listaA = await api<{ id: string }[]>("/membros", 200, adminA);
  const listaB = await api<{ id: string }[]>("/membros", 200, adminB);
  assert.ok(listaA.some((m) => m.id === convidado.id));
  assert.ok(listaB.every((m) => m.id !== convidado.id));

  const outro = await api<{ id: string }>("/empresas", 201, adminA, { nome: "Fixture Nest C" });
  await api("/empresas/ativa", 400, adminA);
  assert.equal((await api<{ id: string }>("/empresas/ativa", 200, { ...adminA, ...empresaAHeader })).id, empresaA.id);
  const depois = await api<Perfil>("/auth/me", 200, adminA);
  assert.equal(depois.usuario.id, primeiro.usuario.id);
  assert.deepEqual(depois.empresas.map((e) => e.id), [empresaA.id, outro.id]);
});
