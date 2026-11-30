import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Config } from "../../../infra/config/config";
import { ErroAcesso } from "../domain/acesso";
import { FirebaseIdentidade } from "./firebase-identidade";

type Registro = { uid: string; email: string; displayName?: string; emailVerified: boolean; disabled: boolean };

const erro = (code: string) => Object.assign(new Error(code), { code });

class AuthFalso {
  contas = new Map<string, Registro>();
  criadas = 0;
  corrida?: Registro;
  falha?: Error;

  async getUserByEmail(email: string) {
    if (this.falha) throw this.falha;
    const conta = this.contas.get(email);
    if (!conta) throw erro("auth/user-not-found");
    return conta;
  }

  async createUser({ uid, email, displayName }: { uid: string; email: string; displayName?: string }) {
    if (this.corrida) {
      this.contas.set(email, this.corrida);
      throw erro("auth/email-already-exists");
    }
    this.criadas++;
    const conta = { uid, email, displayName, emailVerified: false, disabled: false };
    this.contas.set(email, conta);
    return conta;
  }
}

function montar() {
  const auth = new AuthFalso();
  const config = { firebase: { projectId: "demo-traco", checkRevoked: false } } as Config;
  const identidade = new FirebaseIdentidade(config);
  Object.assign(identidade, { auth: () => auth });
  return { auth, identidade };
}

async function rejeita(promessa: Promise<unknown>, status: number, detail: string) {
  await assert.rejects(promessa, (error: unknown) => {
    assert.ok(error instanceof ErroAcesso);
    assert.equal(error.status, status);
    assert.equal(error.message, detail);
    return true;
  });
}

describe("FirebaseIdentidade.obterOuCriar", () => {
  test("cria a conta traco-membro- uma vez e a reaproveita no reenvio", async () => {
    const { auth, identidade } = montar();
    const primeira = await identidade.obterOuCriar("nova@exemplo.test", "Pessoa");
    assert.match(primeira.uid, /^traco-membro-[0-9a-f]{32}$/);
    const segunda = await identidade.obterOuCriar("nova@exemplo.test", "Pessoa");
    assert.deepEqual(segunda, primeira);
    assert.equal(auth.criadas, 1);
  });

  test("usa a conta criada por outra requisição na corrida do createUser", async () => {
    const { auth, identidade } = montar();
    auth.corrida = { uid: "traco-membro-outra", email: "nova@exemplo.test", emailVerified: false, disabled: false };
    const conta = await identidade.obterOuCriar("nova@exemplo.test", null);
    assert.equal(conta.uid, "traco-membro-outra");
  });

  test("recusa conta própria sem e-mail confirmado e conta desativada", async () => {
    const { auth, identidade } = montar();
    auth.contas.set("a@exemplo.test", { uid: "uid-a", email: "a@exemplo.test", emailVerified: false, disabled: false });
    auth.contas.set("b@exemplo.test", { uid: "uid-b", email: "b@exemplo.test", emailVerified: true, disabled: true });
    await rejeita(identidade.obterOuCriar("a@exemplo.test", null), 409,
      "A pessoa precisa confirmar o e-mail da conta existente antes de ser adicionada.");
    await rejeita(identidade.obterOuCriar("b@exemplo.test", null), 409, "Esta conta está desativada no serviço de autenticação.");
  });

  test("traduz falhas do Firebase nos status do legado", async () => {
    const { auth, identidade } = montar();
    auth.falha = erro("auth/invalid-email");
    await rejeita(identidade.obterOuCriar("x", null), 400, "O serviço de contas rejeitou os dados do usuário.");
    auth.falha = erro("auth/internal-error");
    await rejeita(identidade.obterOuCriar("x@exemplo.test", null), 503,
      "Não foi possível acessar o serviço de contas. Tente novamente.");
  });
});
