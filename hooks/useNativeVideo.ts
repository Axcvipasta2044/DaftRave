"use client";

import { useCallback, useEffect, useState } from "react";
import type { PlaybackSync } from "@/types";

interface DaftRaveNativeVideoBridge {
  isVideoPickerSupported?: () => boolean;
  openVideoPicker?: (platform: "youtube" | "facebook" | "tiktok") => void;
  openSyncedPlayer?: (
    platform: "youtube" | "facebook",
    url: string,
    initialTime: number,
    isPlaying: boolean,
  ) => void;
  syncSyncedPlayer?: (action: "play" | "pause" | "seek", currentTime: number) => void;
  closeSyncedPlayer?: () => void;
  updateSyncedPlayerBounds?: (
    left: number,
    top: number,
    width: number,
    height: number,
    visible: boolean,
  ) => void;
}

export type NativeVideoEvent =
  | { type: "picked"; platform: "youtube" | "facebook" | "tiktok"; url: string; videoId: string }
  | { type: "playback"; action: "play" | "pause" | "seek"; currentTime: number }
  | { type: "streamDetected"; kind: "mp4" | "m3u8"; url: string }
  | { type: "playerClosed" };

declare global {
  interface Window {
    __daftraveNativeVideoEvent?: (event: NativeVideoEvent) => void;
  }
}

function getNativeVideoBridge(): DaftRaveNativeVideoBridge | null {
  if (typeof window === "undefined") return null;
  const raw = window.DaftRaveAndroid as unknown as DaftRaveNativeVideoBridge | undefined;
  if (!raw || typeof raw.openVideoPicker !== "function") return null;
  return raw;
}

interface UseNativeVideoOptions {
  sync: PlaybackSync | null;
  canControl: boolean;
  onAction: (type: PlaybackSync["type"], currentTime: number) => void;
  onPickYouTube: (videoId: string) => void;
  onPickFacebook: (url: string) => void;
  onPickTikTok?: (videoIdOrUrl: string) => void;
}

export function useNativeVideo({
  sync,
  canControl,
  onAction,
  onPickYouTube,
  onPickFacebook,
  onPickTikTok,
}: UseNativeVideoOptions) {
  const [supported, setSupported] = useState(false);
  const [playerActive, setPlayerActive] = useState(false);
  const [detectedStream, setDetectedStream] = useState<{
    kind: "mp4" | "m3u8";
    url: string;
  } | null>(null);

  useEffect(() => {
    const check = () => {
      try {
        setSupported(Boolean(getNativeVideoBridge()?.isVideoPickerSupported?.()));
      } catch {
        setSupported(false);
      }
    };
    check();
    window.addEventListener("daftrave-android-ready", check);
    const timer = window.setTimeout(check, 400);
    return () => {
      window.removeEventListener("daftrave-android-ready", check);
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.__daftraveNativeVideoEvent = (event: NativeVideoEvent) => {
      if (!event || typeof event.type !== "string") return;
      if (event.type === "picked") {
        if (event.platform === "youtube" && event.videoId) {
          onPickYouTube(event.videoId);
        } else if (event.platform === "facebook" && event.url) {
          onPickFacebook(event.url);
        } else if (event.platform === "tiktok" && (event.videoId || event.url)) {
          onPickTikTok?.(event.videoId || event.url);
        }
      } else if (event.type === "playback" && canControl) {
        onAction(event.action, typeof event.currentTime === "number" ? event.currentTime : 0);
      } else if (event.type === "streamDetected") {
        setDetectedStream({ kind: event.kind, url: event.url });
      } else if (event.type === "playerClosed") {
        setPlayerActive(false);
        setDetectedStream(null);
      }
    };
    return () => {
      delete window.__daftraveNativeVideoEvent;
    };
  }, [canControl, onAction, onPickFacebook, onPickTikTok, onPickYouTube]);

  useEffect(() => {
    if (!playerActive || !sync) return;
    const elapsed = sync.isPlaying ? Math.max(0, (Date.now() - sync.sentAt) / 1000) : 0;
    const targetTime = Math.max(0, (sync.currentTime || 0) + elapsed);
    getNativeVideoBridge()?.syncSyncedPlayer?.(sync.type, targetTime);
  }, [playerActive, sync]);

  // Keep the native Android WebView pixel-locked to the exact video slot rectangle during scrolling/resizing.
  useEffect(() => {
    if (!playerActive || typeof window === "undefined") return;
    const bridge = getNativeVideoBridge();
    if (!bridge?.updateSyncedPlayerBounds) return;

    let rafId = 0;
    const syncBounds = () => {
      const slot = document.querySelector<HTMLElement>(
        "[data-native-video-slot], [data-youtube-viewport]",
      );
      if (!slot) {
        bridge.updateSyncedPlayerBounds?.(0, 0, 0, 0, false);
        return;
      }
      const rect = slot.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const visible =
        rect.width > 10 &&
        rect.height > 10 &&
        rect.bottom > 0 &&
        rect.top < window.innerHeight;
      bridge.updateSyncedPlayerBounds?.(
        Math.round(rect.left * dpr),
        Math.round(rect.top * dpr),
        Math.round(rect.width * dpr),
        Math.round(rect.height * dpr),
        visible,
      );
    };

    const tick = () => {
      syncBounds();
      rafId = window.requestAnimationFrame(tick);
    };

    syncBounds();
    window.addEventListener("scroll", syncBounds, { passive: true, capture: true });
    window.addEventListener("resize", syncBounds);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", syncBounds, { capture: true });
      window.removeEventListener("resize", syncBounds);
    };
  }, [playerActive]);

  const openVideoPicker = useCallback((platform: "youtube" | "facebook" | "tiktok") => {
    getNativeVideoBridge()?.openVideoPicker?.(platform);
  }, []);

  const openSyncedPlayer = useCallback(
    (platform: "youtube" | "facebook", url: string, initialTime = 0, isPlaying = false) => {
      const bridge = getNativeVideoBridge();
      if (!bridge?.openSyncedPlayer) return;
      setDetectedStream(null);
      setPlayerActive(true);
      bridge.openSyncedPlayer(platform, url, initialTime, isPlaying);
    },
    [],
  );

  const closeSyncedPlayer = useCallback(() => {
    getNativeVideoBridge()?.closeSyncedPlayer?.();
    setPlayerActive(false);
    setDetectedStream(null);
  }, []);

  return {
    supported,
    playerActive,
    detectedStream,
    openVideoPicker,
    openSyncedPlayer,
    closeSyncedPlayer,
  };
}
