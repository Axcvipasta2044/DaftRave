import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "daftRave — Watch together",
    template: "%s · daftRave",
  },
  description: "Disfruta YouTube sincronizado con tus amigos, estés donde estés.",
  applicationName: "daftRave",
  appleWebApp: {
    capable: true,
    title: "daftRave",
    statusBarStyle: "black-translucent",
  },
  icons: {
    apple: "/pwa-192.png",
  },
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
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#05070B",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://realtime.ably.io" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://static.klipy.com" />
        <link rel="preconnect" href="https://www.youtube.com" />
        <link rel="preconnect" href="https://i.ytimg.com" />
      </head>
      <body>{children}</body>
    </html>
  );
}
