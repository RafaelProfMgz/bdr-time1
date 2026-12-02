import { Esqueleto } from "@/components/guia/Esqueleto";

/** Esqueleto no formato da tela: frase-guia, trilho e lista de tarefas. */
export default function Carregando() {
  return (
    <div aria-busy="true" className="flex flex-col gap-8">
      <p role="status" className="sr-only">
        Carregando
      </p>
      <header>
        <Esqueleto className="!h-[34px] !w-3/5" />
        <Esqueleto className="mt-2.5 !h-[34px] !w-2/5" />
        <Esqueleto className="mt-4 !w-[46%]" />
        <div className="mt-5 flex gap-3">
          <Esqueleto className="!h-11 !w-56 !rounded-lg" />
          <Esqueleto className="!h-11 !w-40 !rounded-lg" />
        </div>
      </header>
      <Esqueleto className="!h-[3px] max-w-[760px]" />
      <div className="grid gap-10 min-[1000px]:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid gap-[18px]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="grid grid-cols-[28px_1fr] items-center gap-3.5 min-[760px]:grid-cols-[28px_1fr_120px]">
              <Esqueleto className="!size-[22px] !rounded-full" />
              <div>
                <Esqueleto className="!w-[70%]" />
                <Esqueleto className="mt-2 !h-2.5 !w-[45%]" />
              </div>
              <Esqueleto className="!h-9 !rounded-lg max-[759px]:hidden" />
            </div>
          ))}
        </div>
        <Esqueleto className="!h-[140px] !rounded-2xl" />
      </div>
    </div>
  );
}
