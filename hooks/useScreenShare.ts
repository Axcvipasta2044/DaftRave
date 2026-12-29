"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RoomSignalEvent } from "@/hooks/useRoom";

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
];

export type ScreenShareStatus = "idle" | "connecting" | "live" | "error";

export interface ScreenSharer {
  id: string;
  name: string;
}

interface UseScreenShareOptions {
  userId: string;
  userName: string;
  connected: boolean;
  publishSignal: (eventName: string, data: Record<string, unknown>) => Promise<boolean>;
  setScreenSignalHandler: (handler: ((event: RoomSignalEvent) => void) | null) => void;
}

interface DaftRaveAndroidBridge {
  isScreenShareSupported(): boolean;
  startScreenShare(): void;
  stopScreenShare(): void;
  addViewer(viewerId: string): void;
  removeViewer(viewerId: string): void;
  handleAnswer(viewerId: string, sdpJson: string): void;
  handleIce(viewerId: string, candidateJson: string): void;
  setIceServers?(iceServersJson: string): void;
}

type NativeScreenEvent =
  | { type: "started" }
  | { type: "stopped" }
  | { type: "viewerCount"; count: number }
  | { type: "offer"; targetId: string; sdp: RTCSessionDescriptionInit }
  | { type: "ice"; targetId: string; candidate: RTCIceCandidateInit }
  | { type: "error"; message: string };

declare global {
  interface Window {
    DaftRaveAndroid?: DaftRaveAndroidBridge;
    __daftraveNativeScreenCallback?: (event: NativeScreenEvent) => void;
  }
}

function getNativeBridge(): DaftRaveAndroidBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = window.DaftRaveAndroid;
  if (!bridge) return null;
  try {
    if (typeof bridge.startScreenShare === "function") return bridge;
  } catch {
    return null;
  }
  return null;
}

export function useScreenShare({
  userId,
  userName,
  connected,
  publishSignal,
  setScreenSignalHandler,
}: UseScreenShareOptions) {
  const [isSupported, setIsSupported] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [activeSharer, setActiveSharer] = useState<ScreenSharer | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [viewerCount, setViewerCount] = useState(0);
  const [status, setStatus] = useState<ScreenShareStatus>("idle");
  const [error, setError] = useState("");

  const localStreamRef = useRef<MediaStream | null>(null);
  const nativeSharingRef = useRef(false);
  const iceServersRef = useRef<RTCIceServer[]>(DEFAULT_ICE_SERVERS);
  const viewerPeersRef = useRef(new Map<string, RTCPeerConnection>());
  const viewerPeerRef = useRef<RTCPeerConnection | null>(null);
  const activeSharerRef = useRef<ScreenSharer | null>(null);
  const pendingIceRef = useRef(new Map<string, RTCIceCandidateInit[]>());
  const userIdRef = useRef(userId);
  const userNameRef = useRef(userName);
  const publishRef = useRef(publishSignal);

  activeSharerRef.current = activeSharer;
  userIdRef.current = userId;
  userNameRef.current = userName;
  publishRef.current = publishSignal;

  useEffect(() => {
    const checkSupport = () => {
      let hasNative = false;
      try {
        hasNative = Boolean(getNativeBridge()?.isScreenShareSupported());
      } catch {
        hasNative = false;
      }
      setIsSupported(
        hasNative ||
          (typeof navigator !== "undefined" &&
            typeof navigator.mediaDevices?.getDisplayMedia === "function" &&
            typeof RTCPeerConnection === "function"),
      );
    };

    checkSupport();
    window.addEventListener("daftrave-android-ready", checkSupport);
    const retryTimer = window.setTimeout(checkSupport, 400);

    // Fetch TURN/STUN config if configured on Vercel; falls back cleanly to STUN.
    fetch("/api/turn", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { iceServers?: RTCIceServer[] } | null) => {
        if (data?.iceServers && Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          iceServersRef.current = data.iceServers;
          getNativeBridge()?.setIceServers?.(JSON.stringify(data.iceServers));
        }
      })
      .catch(() => undefined);

    return () => {
      window.removeEventListener("daftrave-android-ready", checkSupport);
      window.clearTimeout(retryTimer);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.__daftraveNativeScreenCallback = (event: NativeScreenEvent) => {
      if (!event || typeof event.type !== "string") return;
      if (event.type === "started") {
        nativeSharingRef.current = true;
        setIsSharing(true);
        setActiveSharer({ id: userIdRef.current, name: userNameRef.current });
        setStatus("live");
        setError("");
        void publishRef.current("screen:start", { userName: userNameRef.current });
      } else if (event.type === "stopped") {
        const wasSharing = nativeSharingRef.current;
        nativeSharingRef.current = false;
        setIsSharing(false);
        setStream(null);
        setViewerCount(0);
        setStatus("idle");
        setActiveSharer((prev) => (prev?.id === userIdRef.current ? null : prev));
        if (wasSharing && userIdRef.current) {
          void publishRef.current("screen:stop", { userName: userNameRef.current });
        }
      } else if (event.type === "viewerCount" && typeof event.count === "number") {
        setViewerCount(event.count);
      } else if (event.type === "offer") {
        void publishRef.current("screen:offer", {
          targetId: event.targetId,
          sdp: event.sdp,
        });
      } else if (event.type === "ice") {
        void publishRef.current("screen:ice", {
          targetId: event.targetId,
          candidate: event.candidate,
        });
      } else if (event.type === "error") {
        nativeSharingRef.current = false;
        setIsSharing(false);
        setStatus("error");
        setError(event.message || "No se pudo iniciar la captura de pantalla en Android.");
      }
    };
    return () => {
      delete window.__daftraveNativeScreenCallback;
    };
  }, []);

  const closeViewerPeer = useCallback(() => {
    if (viewerPeerRef.current) {
      try {
        viewerPeerRef.current.close();
      } catch {
        // ignore
      }
      viewerPeerRef.current = null;
    }
  }, []);

  const closeAllPresenterPeers = useCallback(() => {
    for (const pc of viewerPeersRef.current.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    viewerPeersRef.current.clear();
    setViewerCount(0);
  }, []);

  const stopSharing = useCallback(
    (notify = true) => {
      const local = localStreamRef.current;
      if (local) {
        for (const track of local.getTracks()) {
          track.onended = null;
          track.stop();
        }
        localStreamRef.current = null;
      }
      const nativeBridge = getNativeBridge();
      if (nativeSharingRef.current && nativeBridge) {
        nativeBridge.stopScreenShare();
      }
      nativeSharingRef.current = false;
      closeAllPresenterPeers();
      pendingIceRef.current.clear();
      setIsSharing(false);
      setStream(null);
      setStatus("idle");
      setError("");
      setActiveSharer((prev) => (prev?.id === userIdRef.current ? null : prev));
      if (notify && userIdRef.current) {
        void publishRef.current("screen:stop", { userName: userNameRef.current });
      }
    },
    [closeAllPresenterPeers],
  );

  const flushPendingIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(peerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }, []);

  const createPresenterPeerForViewer = useCallback(
    async (viewerId: string) => {
      const local = localStreamRef.current;
      if (!local || !viewerId || viewerId === userIdRef.current) return;

      const existing = viewerPeersRef.current.get(viewerId);
      if (existing) {
        try {
          existing.close();
        } catch {
          // ignore
        }
      }

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      viewerPeersRef.current.set(viewerId, pc);
      setViewerCount(viewerPeersRef.current.size);

      for (const track of local.getTracks()) {
        pc.addTrack(track, local);
      }

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        void publishRef.current("screen:ice", {
          targetId: viewerId,
          candidate: event.candidate.toJSON(),
        });
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === "failed" ||
          pc.connectionState === "closed"
        ) {
          if (viewerPeersRef.current.get(viewerId) === pc) {
            viewerPeersRef.current.delete(viewerId);
            setViewerCount(viewerPeersRef.current.size);
          }
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        void publishRef.current("screen:offer", {
          targetId: viewerId,
          sdp: pc.localDescription?.toJSON() ?? offer,
        });
      } catch {
        if (viewerPeersRef.current.get(viewerId) === pc) {
          viewerPeersRef.current.delete(viewerId);
          setViewerCount(viewerPeersRef.current.size);
        }
        try {
          pc.close();
        } catch {
          // ignore
        }
      }
    },
    [],
  );

  const handleSignal = useCallback(
    async (event: RoomSignalEvent) => {
      const { name, clientId, data } = event;
      const myId = userIdRef.current;
      if (!clientId || !myId) return;

      if (name === "screen:query") {
        if (clientId !== myId && (localStreamRef.current || nativeSharingRef.current)) {
          void publishRef.current("screen:present", {
            targetId: clientId,
            userName: userNameRef.current,
          });
        }
        return;
      }

      if (name === "screen:present") {
        if (
          data.targetId !== myId ||
          clientId === myId ||
          localStreamRef.current ||
          nativeSharingRef.current
        ) {
          return;
        }
        const sharerName =
          typeof data.userName === "string" && data.userName.trim()
            ? data.userName.trim().slice(0, 24)
            : "Alguien";
        setActiveSharer({ id: clientId, name: sharerName });
        setStatus("connecting");
        setError("");
        void publishRef.current("screen:join", { targetId: clientId });
        return;
      }

      if (name === "screen:start") {
        if (clientId === myId) return;
        // If we were sharing and someone else started, ignore unless we stopped.
        if (localStreamRef.current || nativeSharingRef.current) return;
        const sharerName =
          typeof data.userName === "string" && data.userName.trim()
            ? data.userName.trim().slice(0, 24)
            : "Alguien";
        closeViewerPeer();
        setActiveSharer({ id: clientId, name: sharerName });
        setStream(null);
        setStatus("connecting");
        setError("");
        void publishRef.current("screen:join", { targetId: clientId });
        return;
      }

      if (name === "screen:stop") {
        if (clientId === activeSharerRef.current?.id) {
          closeViewerPeer();
          pendingIceRef.current.delete(clientId);
          setActiveSharer(null);
          setStream(null);
          setStatus("idle");
          setError("");
        }
        return;
      }

      if (name === "screen:peer-left") {
        if (nativeSharingRef.current) {
          getNativeBridge()?.removeViewer(clientId);
        }
        const peer = viewerPeersRef.current.get(clientId);
        if (peer) {
          try {
            peer.close();
          } catch {
            // ignore
          }
          viewerPeersRef.current.delete(clientId);
          setViewerCount(viewerPeersRef.current.size);
        }
        pendingIceRef.current.delete(clientId);
        if (clientId === activeSharerRef.current?.id && !localStreamRef.current) {
          closeViewerPeer();
          setActiveSharer(null);
          setStream(null);
          setStatus("idle");
          setError("");
        }
        return;
      }

      if (name === "screen:join") {
        if (data.targetId !== myId) return;
        if (nativeSharingRef.current) {
          getNativeBridge()?.addViewer(clientId);
          return;
        }
        if (!localStreamRef.current) return;
        await createPresenterPeerForViewer(clientId);
        return;
      }

      if (name === "screen:offer") {
        if (data.targetId !== myId || localStreamRef.current || nativeSharingRef.current) return;
        const sdp = data.sdp as RTCSessionDescriptionInit | undefined;
        if (!sdp || !sdp.type || !sdp.sdp) return;

        closeViewerPeer();
        const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
        viewerPeerRef.current = pc;
        setStatus("connecting");
        setError("");

        pc.ontrack = (trackEvent) => {
          const remoteStream = trackEvent.streams[0];
          if (remoteStream) {
            setStream(remoteStream);
            setStatus("live");
          }
        };

        pc.onicecandidate = (iceEvent) => {
          if (!iceEvent.candidate) return;
          void publishRef.current("screen:ice", {
            targetId: clientId,
            candidate: iceEvent.candidate.toJSON(),
          });
        };

        pc.onconnectionstatechange = () => {
          if (pc !== viewerPeerRef.current) return;
          if (pc.connectionState === "connected") {
            setStatus("live");
            setError("");
          } else if (pc.connectionState === "failed") {
            setStatus("error");
            setError("No se pudo conectar al video en vivo (la red puede bloquear P2P).");
          }
        };

        try {
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          await flushPendingIce(clientId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          void publishRef.current("screen:answer", {
            targetId: clientId,
            sdp: pc.localDescription?.toJSON() ?? answer,
          });
        } catch {
          setStatus("error");
          setError("No se pudo negociar la transmisión de pantalla.");
        }
        return;
      }

      if (name === "screen:answer") {
        if (data.targetId !== myId) return;
        const sdp = data.sdp as RTCSessionDescriptionInit | undefined;
        if (!sdp || !sdp.type || !sdp.sdp) return;
        if (nativeSharingRef.current) {
          getNativeBridge()?.handleAnswer(clientId, JSON.stringify(sdp));
          return;
        }
        if (!localStreamRef.current) return;
        const pc = viewerPeersRef.current.get(clientId);
        if (!pc) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          await flushPendingIce(clientId, pc);
        } catch {
          // ignore
        }
        return;
      }

      if (name === "screen:ice") {
        if (data.targetId !== myId) return;
        const candidate = data.candidate as RTCIceCandidateInit | undefined;
        if (!candidate) return;
        if (nativeSharingRef.current) {
          getNativeBridge()?.handleIce(clientId, JSON.stringify(candidate));
          return;
        }
        const pc = localStreamRef.current
          ? viewerPeersRef.current.get(clientId)
          : viewerPeerRef.current;
        if (pc && pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch {
            // ignore
          }
        } else {
          const list = pendingIceRef.current.get(clientId) ?? [];
          if (list.length < 40) {
            list.push(candidate);
            pendingIceRef.current.set(clientId, list);
          }
        }
      }
    },
    [closeViewerPeer, createPresenterPeerForViewer, flushPendingIce],
  );

  useEffect(() => {
    setScreenSignalHandler((event) => {
      void handleSignal(event);
    });
    return () => {
      setScreenSignalHandler(null);
    };
  }, [handleSignal, setScreenSignalHandler]);

  // Late-joining viewers check if someone in the room is already sharing screen.
  useEffect(() => {
    if (!connected || !userId || isSharing) return;
    const timer = window.setTimeout(() => {
      void publishRef.current("screen:query", {});
    }, 600);
    return () => window.clearTimeout(timer);
  }, [connected, userId, isSharing]);

  useEffect(() => {
    return () => {
      const local = localStreamRef.current;
      if (local) {
        for (const track of local.getTracks()) {
          track.onended = null;
          track.stop();
        }
        localStreamRef.current = null;
      }
      closeViewerPeer();
      for (const pc of viewerPeersRef.current.values()) {
        try {
          pc.close();
        } catch {
          // ignore
        }
      }
      viewerPeersRef.current.clear();
    };
  }, [closeViewerPeer]);

  const startSharing = useCallback(async () => {
    setError("");
    if (activeSharerRef.current && activeSharerRef.current.id !== userIdRef.current) {
      setError(`${activeSharerRef.current.name} ya está compartiendo pantalla.`);
      return;
    }

    const nativeBridge = getNativeBridge();
    if (nativeBridge && nativeBridge.isScreenShareSupported()) {
      nativeBridge.startScreenShare();
      return;
    }

    if (
      typeof navigator === "undefined" ||
      typeof navigator.mediaDevices?.getDisplayMedia !== "function"
    ) {
      setError("Tu navegador no permite compartir pantalla desde la web.");
      setStatus("error");
      return;
    }

    try {
      const mediaStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 30 } },
        audio: true,
      });

      localStreamRef.current = mediaStream;
      setStream(mediaStream);
      setIsSharing(true);
      setActiveSharer({ id: userIdRef.current, name: userNameRef.current });
      setStatus("live");
      setError("");

      const videoTrack = mediaStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopSharing(true);
        };
      }

      void publishRef.current("screen:start", { userName: userNameRef.current });
    } catch (cause) {
      const isCancelled =
        cause instanceof DOMException &&
        (cause.name === "NotAllowedError" || cause.name === "AbortError");
      if (!isCancelled) {
        setError("No se pudo iniciar la transmisión de pantalla.");
        setStatus("error");
      }
    }
  }, [stopSharing]);

  const retryViewing = useCallback(() => {
    const sharer = activeSharerRef.current;
    if (!sharer || sharer.id === userIdRef.current) return;
    closeViewerPeer();
    setStream(null);
    setStatus("connecting");
    setError("");
    void publishRef.current("screen:join", { targetId: sharer.id });
  }, [closeViewerPeer]);

  return {
    isSupported,
    isSharing,
    activeSharer,
    stream,
    viewerCount,
    status,
    error,
    startSharing,
    stopSharing,
    retryViewing,
  };
}
