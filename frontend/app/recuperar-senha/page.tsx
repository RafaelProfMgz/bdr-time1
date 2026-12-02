import type { Metadata } from "next";
import { Suspense } from "react";
import { FormularioRecuperarSenha } from "./FormularioRecuperarSenha";

export const metadata: Metadata = {
  title: "Recuperar senha | TRAÇO",
  description: "Receba por e-mail um link para definir uma nova senha do TRAÇO.",
};

export default function RecuperarSenha() {
  return (
    <Suspense fallback={null}>
      <FormularioRecuperarSenha />
    </Suspense>
  );
}
