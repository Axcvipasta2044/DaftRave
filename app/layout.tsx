import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "daftRave — Watch together",
    template: "%s · daftRave",
  },
  description: "Disfruta YouTube sincronizado con tus amigos, estés donde estés.",
  openGraph: {
    title: "daftRave — Watch together",
    description: "Crea una sala, comparte el código y disfruta YouTube sincronizado en tiempo real.",
    type: "website",
    locale: "es_ES",
  },
  twitter: {
    card: "summary",
    title: "daftRave — Watch together",
    description: "Disfruta YouTube sincronizado con tus amigos, estés donde estés.",
  },
};

export const viewport: Viewport = {
  themeColor: "#05070B",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
