import "@/app/acesso.css";
/** As três barras do logo pulsando, para botões em andamento. Decorativo: o botão leva aria-busy. */
export function BarrasCarregando() {
  return (
    <span aria-hidden="true" className="barras-carregando">
      <span />
      <span />
      <span />
    </span>
  );
}
