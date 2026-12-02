import type { Metadata } from "next";
import { FormularioRecuperarSenha } from "./FormularioRecuperarSenha";

export const metadata: Metadata = {
  title: "Recuperar senha | TRAÇO",
  description: "Receba por e-mail um link para definir uma nova senha do TRAÇO.",
};

export default async function RecuperarSenha({ searchParams }: { searchParams: Promise<{ email?: string | string[] }> }) {
  const { email } = await searchParams;
  return <FormularioRecuperarSenha emailInicial={typeof email === "string" ? email : ""} />;
}
