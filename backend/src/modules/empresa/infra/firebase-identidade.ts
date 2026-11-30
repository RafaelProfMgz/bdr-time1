import { randomUUID } from "node:crypto";
import { Inject, Injectable, OnApplicationShutdown } from "@nestjs/common";
import { applicationDefault, cert, deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type UserRecord } from "firebase-admin/auth";
import { CONFIG, type Config } from "../../../infra/config/config";
import type { Identidade } from "../application/portas";
import { ErroAcesso } from "../domain/acesso";

const UID_PROVISIONADO = "traco-membro-";

function codigo(error: unknown) {
  return error && typeof error === "object" && "code" in error ? error.code : undefined;
}

@Injectable()
export class FirebaseIdentidade implements Identidade, OnApplicationShutdown {
  private app?: App;
  private readonly checarRevogacao: boolean;

  constructor(@Inject(CONFIG) private readonly config: Config) {
    const { firebase } = config;
    this.checarRevogacao = firebase.checkRevoked && !firebase.emulatorHost && Boolean(firebase.credentials);
  }

  private auth() {
    const { firebase } = this.config;
    if (!this.app) {
      const credential = firebase.credentials && !firebase.emulatorHost
        ? cert(JSON.parse(firebase.credentials)) : applicationDefault();
      this.app = initializeApp({ projectId: firebase.projectId, credential }, `traco-auth-${randomUUID()}`);
    }
    return getAuth(this.app);
  }

  async verificar(token: string) {
    try {
      const claims = await this.auth().verifyIdToken(token, this.checarRevogacao);
      return { uid: claims.uid, email: claims.email ?? "", nome: claims.name ?? null,
        authTime: claims.auth_time, metodo: claims.firebase.sign_in_provider };
    } catch (error) {
      switch (codigo(error)) {
        case "auth/id-token-expired":
          throw new ErroAcesso(401, "Sessão expirada");
        case "auth/id-token-revoked":
        case "auth/user-disabled":
          throw new ErroAcesso(401, "Sessão encerrada ou conta desativada");
        case "auth/argument-error":
        case "auth/invalid-id-token":
          throw new ErroAcesso(401, "Token inválido");
        default:
          throw new ErroAcesso(401, "Não foi possível validar a sessão. Tente novamente.");
      }
    }
  }

  async obterOuCriar(email: string, nome: string | null) {
    let conta: UserRecord;
    try {
      const auth = this.auth();
      try {
        conta = await auth.getUserByEmail(email);
      } catch (error) {
        if (codigo(error) !== "auth/user-not-found") throw error;
        try {
          conta = await auth.createUser({ uid: UID_PROVISIONADO + randomUUID().replaceAll("-", ""),
            email, displayName: nome ?? undefined });
        } catch (error) {
          if (codigo(error) !== "auth/email-already-exists") throw error;
          conta = await auth.getUserByEmail(email);
        }
      }
    } catch (error) {
      if (["auth/invalid-email", "auth/invalid-display-name", "auth/invalid-argument"].includes(String(codigo(error)))) {
        throw new ErroAcesso(400, "O serviço de contas rejeitou os dados do usuário.");
      }
      throw new ErroAcesso(503, "Não foi possível acessar o serviço de contas. Tente novamente.");
    }
    if (conta.disabled) throw new ErroAcesso(409, "Esta conta está desativada no serviço de autenticação.");
    if (!conta.emailVerified && !conta.uid.startsWith(UID_PROVISIONADO)) {
      throw new ErroAcesso(409, "A pessoa precisa confirmar o e-mail da conta existente antes de ser adicionada.");
    }
    return { uid: conta.uid, email: conta.email ?? email, nome: conta.displayName ?? null };
  }

  async onApplicationShutdown() {
    if (this.app) await deleteApp(this.app);
  }
}
