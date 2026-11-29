"use client";

import type { CSSProperties } from "react";
import { Toaster as SonnerToaster, type ToasterProps } from "sonner";

const OFFSET_DESKTOP = { right: "1rem", bottom: "var(--toaster-bottom-offset)" } as const;
const OFFSET_CELULAR = {
  right: "1rem",
  bottom: "calc(4rem + env(safe-area-inset-bottom) + 1rem)",
} as const;

export function Toaster({
  position = "bottom-right",
  offset = OFFSET_DESKTOP,
  mobileOffset = OFFSET_CELULAR,
  style,
  ...props
}: ToasterProps) {
  return (
    <SonnerToaster
      {...props}
      position={position}
      offset={offset}
      mobileOffset={mobileOffset}
      style={{
        "--normal-bg": "var(--surface)",
        "--normal-text": "var(--foreground)",
        "--normal-border": "var(--border)",
        ...style,
      } as CSSProperties}
    />
  );
}
