import { PaginaDeErro } from "@/components/PaginaDeErro";

export default function NaoAutorizado() {
  return <PaginaDeErro codigo={401} />;
}
