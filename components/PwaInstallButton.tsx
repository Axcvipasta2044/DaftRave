"use client";

import { Download, Share } from "lucide-react";
import { useEffect, useState } from "react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches
  );
}

function isIosDevice(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function PwaInstallButton() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    setInstalled(isStandalone());
    setIos(isIosDevice());

    function handleBeforeInstallPrompt(event: Event) {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    }

    function handleInstalled() {
      setInstalled(true);
      setInstallPrompt(null);
      setShowInstructions(false);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  async function installApp() {
    if (!installPrompt) {
      setShowInstructions((current) => !current);
      return;
    }

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === "accepted") setInstalled(true);
      else setShowInstructions(true);
    } catch (error) {
      console.error("Could not show the PWA install prompt:", error);
      setInstallPrompt(null);
      setShowInstructions(true);
    }
  }

  if (installed) return null;

  return (
    <div className="relative mt-5 sm:mt-6">
      <button
        type="button"
        onClick={() => void installApp()}
        aria-expanded={showInstructions}
        aria-controls="pwa-install-help"
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-blue/40 bg-blue/10 px-4 py-2.5 text-sm font-semibold text-blue-bright transition hover:border-blue/70 hover:bg-blue/20"
      >
        <Download size={16} />
        Instalar daftRave
      </button>
      {showInstructions && (
        <div
          id="pwa-install-help"
          role="status"
          className="mt-3 max-w-md rounded-xl border border-[#263448] bg-[#0b1018] p-3 text-xs leading-5 text-[#cbd6e5]"
        >
          {ios ? (
            <p className="flex items-start gap-2">
              <Share size={15} className="mt-0.5 shrink-0 text-blue-bright" />
              En Safari, toca <strong>Compartir</strong> y luego{" "}
              <strong>Añadir a pantalla de inicio</strong>.
            </p>
          ) : (
            <p>
              Abre el menú del navegador y elige <strong>Instalar aplicación</strong> o{" "}
              <strong>Añadir a pantalla de inicio</strong>. En iPhone, abre esta página en Safari.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
