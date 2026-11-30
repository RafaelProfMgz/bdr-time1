export const WORKER_NEST_ATIVO = "WORKER_NEST_ATIVO";

export function workerAtivo(env: NodeJS.ProcessEnv = process.env) {
  const valor = env[WORKER_NEST_ATIVO]?.trim().toLowerCase();
  if (!valor || valor === "false") return false;
  if (valor === "true") return true;
  throw new Error(`${WORKER_NEST_ATIVO} aceita apenas true ou false`);
}
