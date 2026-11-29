/** Logotipo do Traço (DESIGN.md seção 7): barras 1 : 2 : 3 em accent, primary e foreground. */
export function Logo({
  className = "",
  animado = false,
}: {
  className?: string;
  animado?: boolean;
}) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span
        aria-hidden="true"
        className={`flex flex-col gap-[3px]${animado ? " logo-barras-animadas" : ""}`}
      >
        <span className="block h-[4px] w-2 rounded-sm bg-accent" />
        <span className="block h-[4px] w-4 rounded-sm bg-primary" />
        <span className="block h-[4px] w-6 rounded-sm bg-foreground" />
      </span>
      <span className="text-xl font-semibold tracking-tight">traço</span>
    </span>
  );
}
