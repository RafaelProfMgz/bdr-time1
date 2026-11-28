import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";

// Configuração web do Firebase: identificadores públicos, não segredos (ver .env.example).
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const firebaseConfigurado = Boolean(config.apiKey && config.authDomain && config.projectId);

let auth: Auth | null = null;

/** Auth do Firebase, criado só no navegador e na primeira chamada. */
export function getFirebaseAuth(): Auth {
  if (!firebaseConfigurado) {
    throw new Error("Firebase não configurado: preencha NEXT_PUBLIC_FIREBASE_* no .env.local");
  }
  if (!auth) {
    const app: FirebaseApp = getApps()[0] ?? initializeApp(config);
    auth = getAuth(app);
    auth.languageCode = "pt-BR"; // e-mails do Firebase (redefinição de senha) em português
  }
  return auth;
}
