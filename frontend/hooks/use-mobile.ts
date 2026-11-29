import * as React from "react"

const MOBILE_BREAKPOINT = 768
const CONSULTA = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`

function assinar(aviso: () => void) {
  const mql = window.matchMedia(CONSULTA)
  mql.addEventListener("change", aviso)
  return () => mql.removeEventListener("change", aviso)
}

/** true abaixo de 768 px (mesmo corte do `md:` do Tailwind). */
export function useIsMobile() {
  return React.useSyncExternalStore(
    assinar,
    () => window.matchMedia(CONSULTA).matches,
    () => false,
  )
}
