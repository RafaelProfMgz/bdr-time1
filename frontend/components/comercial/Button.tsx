import type { ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "link" | "outline";
  size?: "sm" | "icon";
};

/** Variantes usadas pelo painel, sem alterar os botões existentes do Traço. */
export function Button({ variant = "link", size, className = "", ...props }: ButtonProps) {
  const appearance = variant === "outline"
    ? "rounded-md border border-border-input bg-surface px-3 hover:bg-surface-muted active:scale-[0.97] motion-reduce:active:scale-100"
    : "text-[var(--primary-text)] underline-offset-4 hover:underline";
  const dimensions = size === "icon" ? "size-10 shrink-0" : size === "sm" ? "min-h-10" : "min-h-6";
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 font-medium transition-[color,background-color,transform] duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 ${appearance} ${dimensions} ${className}`}
      {...props}
    />
  );
}
