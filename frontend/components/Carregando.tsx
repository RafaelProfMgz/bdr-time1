"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ATRASO_SKELETON_MS, deveExibirSkeleton } from "@/lib/carregamento";

export function Carregando({
  children,
  className = "",
  rotulo = "Carregando…",
}: {
  children: ReactNode;
  className?: string;
  rotulo?: string;
}) {
  const [exibirSkeleton, setExibirSkeleton] = useState(() => deveExibirSkeleton(0));

  useEffect(() => {
    const timer = window.setTimeout(
      () => setExibirSkeleton(deveExibirSkeleton(ATRASO_SKELETON_MS)),
      ATRASO_SKELETON_MS,
    );
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div role="status">
      <span className="sr-only">{rotulo}</span>
      <div
        aria-hidden="true"
        className={`${className} ${exibirSkeleton ? "" : "invisible"}`}
      >
        {children}
      </div>
    </div>
  );
}
