import type { Metadata } from "next";
import type { ReactNode } from "react";

interface RoomLayoutProps {
  children: ReactNode;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ roomId: string }>;
}): Promise<Metadata> {
  const { roomId: rawId } = await params;
  const roomId = (rawId ?? "").toUpperCase();
  const title = `¡Te invito a la sala ${roomId} en daftRave!`;
  const description = `Únete a la sala ${roomId} para ver videos sincronizados, compartir pantalla y chatear en tiempo real.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: "daftRave",
      type: "website",
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

export default function RoomLayout({ children }: RoomLayoutProps) {
  return children;
}
