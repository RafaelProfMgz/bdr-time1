import { unauthorized } from "next/navigation";

export default function AcessoNaoAutorizado() {
  unauthorized();
}
