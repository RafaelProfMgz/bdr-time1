/** Logotipo do Traço (DESIGN.md seção 7): barras 1 : 2 : 3 em accent, primary e foreground. `animar` monta as barras ao abrir (estilo em app/acesso.css). */
export function Logo({ className = "", animar = false }: { className?: string; animar?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span aria-hidden="true" data-animar={animar ? "" : undefined} className="flex flex-col gap-[3px]">
        <span className="logo-barra block h-[4px] w-2 rounded-sm bg-accent" />
        <span className="logo-barra block h-[4px] w-4 rounded-sm bg-primary" />
        <span className="logo-barra block h-[4px] w-6 rounded-sm bg-foreground" />
      </span>
      <span className="font-titulo text-lg font-extrabold tracking-[0.02em] [font-stretch:125%]">TRAÇO</span>
    </span>
  );
}
