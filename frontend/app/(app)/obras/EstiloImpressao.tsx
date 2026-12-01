/** Exportar PDF imprime só o painel aberto: esconde o resto da página e solta o painel da lateral. */
export function EstiloImpressao() {
  return (
    <style>{`@media print {
  body > :not(.painel-lateral) { display: none !important; }
  .painel-lateral.no-print { display: flex !important; position: static !important; width: auto !important; border: 0 !important; animation: none !important; }
  .painel-lateral .overflow-y-auto { overflow: visible !important; }
  .painel-lateral button[aria-label="Fechar painel"] { display: none !important; }
}`}</style>
  );
}
