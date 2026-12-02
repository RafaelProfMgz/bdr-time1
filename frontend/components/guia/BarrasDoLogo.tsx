/** Barras do logo (1:2:3) para estados de carregamento. `montando` as desenha e depois pulsa. */
export function BarrasDoLogo({
  grande = false,
  montando = false,
  className = "",
}: {
  grande?: boolean;
  montando?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`barras-logo ${className}`}
      data-grande={grande ? "" : undefined}
      data-montando={montando ? "" : undefined}
    >
      <i />
      <i />
      <i />
    </span>
  );
}
