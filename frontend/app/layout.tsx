import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Toaster } from "@/components/shadcn/sonner";
import { RegistrarServiceWorker } from "@/components/app/RegistrarServiceWorker";
import { SCRIPT_TEMA } from "@/lib/tema";
import "./globals.css";

// Inter: fonte corporativa moderna, feita para tela, com números tabulares (alinham em coluna).
// JetBrains Mono só para códigos e nomes de arquivo. O next/font serve os arquivos junto com o app.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const mono = JetBrains_Mono({
  variable: "--font-codigo",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Traço",
  description: "O histórico da obra a serviço do próximo orçamento.",
  applicationName: "Traço",
  appleWebApp: { capable: true, title: "Traço", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icons/icone-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#25272A" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${inter.variable} ${mono.variable} h-full antialiased`}
    >
      <head>
        {/* Aplica o tema escolhido antes da primeira pintura (sem piscar o tema errado). */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="flex min-h-full flex-col font-sans text-sm">
        {children}
        <Toaster />
        <RegistrarServiceWorker />
      </body>
    </html>
  );
}
