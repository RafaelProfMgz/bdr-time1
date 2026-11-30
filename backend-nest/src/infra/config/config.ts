function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value?.trim()) throw new Error(`${name} é obrigatório`);
  return value;
}

function integer(env: NodeJS.ProcessEnv, name: string, fallback: number, max: number) {
  const raw = env[name] ?? String(fallback);
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < 1 || value > max) {
    throw new Error(`${name} deve ser um inteiro entre 1 e ${max}`);
  }
  return value;
}

function httpUrl(value: string, name: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} exige uma URL HTTP ou HTTPS`);
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${name} exige uma URL HTTP ou HTTPS sem credenciais`);
  }
  return url;
}

export function readConfig(env = process.env) {
  const environment = required(env, "APP_ENV");
  if (!["local", "hml", "production"].includes(environment)) {
    throw new Error("APP_ENV deve ser local, hml ou production");
  }
  const emulatorHost = env.FIREBASE_AUTH_EMULATOR_HOST;
  if (emulatorHost !== undefined && environment !== "local") {
    throw new Error("FIREBASE_AUTH_EMULATOR_HOST exige APP_ENV=local");
  }
  const projectId = environment === "local" ? env.FIREBASE_PROJECT_ID ?? "demo-traco" :
    required(env, "FIREBASE_PROJECT_ID");
  if (environment === "local" && (projectId !== "demo-traco" ||
    !emulatorHost || !/^[\w.-]+:[1-9]\d{0,4}$/.test(emulatorHost) ||
    Number(emulatorHost.split(":")[1]) > 65535)) {
    throw new Error("APP_ENV=local exige demo-traco e FIREBASE_AUTH_EMULATOR_HOST no formato host:porta");
  }
  const user = required(env, "DB_APP_USER");
  if (user === env.DB_USER || user === "postgres") {
    throw new Error("DB_APP_USER exige um papel de runtime separado");
  }
  const corsOrigins = (env.CORS_ORIGINS ?? "http://localhost:3000")
    .split(",").map((origin) => origin.trim()).filter(Boolean).map((origin) => {
      const url = httpUrl(origin, "CORS_ORIGINS");
      if (url.origin !== origin) throw new Error("CORS_ORIGINS exige origens exatas");
      return origin;
    });
  const optionalUrl = (name: string) => env[name] ? httpUrl(env[name], name).href : undefined;
  return {
    port: integer(env, "PORT", 8001, 65535),
    timeout: integer(env, "DEPENDENCY_TIMEOUT_MS", 1500, 30000),
    corsOrigins,
    database: {
      host: required(env, "DB_HOST"),
      port: integer(env, "DB_PORT", 5432, 65535),
      database: required(env, "DB_NAME"),
      user,
      password: required(env, "DB_APP_PASSWORD"),
      max: integer(env, "DB_POOL_MAX", 5, 100),
    },
    firebase: {
      projectId, emulatorHost, credentials: env.FIREBASE_CREDENTIALS_JSON,
      checkRevoked: !/^(false|0|off|no)$/i.test(env.FIREBASE_CHECK_REVOKED ?? ""),
    },
    aws: {
      region: env.AWS_REGION ?? "us-east-1",
      bucket: env.S3_BUCKET ?? "traco-documentos",
      s3Endpoint: optionalUrl("S3_ENDPOINT_URL"),
      queueUrl: optionalUrl("SQS_QUEUE_URL"),
      sqsEndpoint: optionalUrl("SQS_ENDPOINT_URL"),
    },
    meiliUrl: optionalUrl("MEILI_URL"),
  };
}

export type Config = ReturnType<typeof readConfig>;
export const CONFIG = Symbol("CONFIG");
