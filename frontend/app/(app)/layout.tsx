import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import "./tema.css";

export default function LayoutLogado({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
