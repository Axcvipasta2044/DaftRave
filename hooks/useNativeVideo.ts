"use client";

import { useCallback, useEffect, useState } from "react";
import type { PlaybackSync } from "@/types";

interface DaftRaveNativeVideoBridge {
  isVideoPickerSupported?: () => boolean;
  openVideoPicker?: (platform: "youtube" | "facebook") => void;
  openSyncedPlayer?: (
    platform: "youtube" | "facebook",
    url: string,
    initialTime: number,
    isPlaying: boolean,
  ) => void;
  syncSyncedPlayer?: (action: "play" | "pause" | "seek", currentTime: number) => void;
  closeSyncedPlayer?: () => void;
}

export type NativeVideoEvent =
  | { type: "picked"; platform: "youtube" | "facebook"; url: string; videoId: string }
  | { type: "playback"; action: "play" | "pause"; currentTime: number }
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
}

export function useNativeVideo({
  sync,
  canControl,
  onAction,
  onPickYouTube,
  onPickFacebook,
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
  }, [canControl, onAction, onPickFacebook, onPickYouTube]);

  useEffect(() => {
    if (!playerActive || !sync) return;
    getNativeVideoBridge()?.syncSyncedPlayer?.(sync.type, sync.currentTime || 0);
  }, [playerActive, sync]);

  const openVideoPicker = useCallback((platform: "youtube" | "facebook") => {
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
