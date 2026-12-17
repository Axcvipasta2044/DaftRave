"use client";

import { useEffect, useRef, useState } from "react";

interface MobileKeyboardState {
  keyboardOpen: boolean;
  viewportHeight: number;
  viewportOffsetTop: number;
}

export function useMobileKeyboard(
  chatInputActive: boolean,
  onKeyboardDismissed?: () => void,
): MobileKeyboardState {
  const [state, setState] = useState<MobileKeyboardState>({
    keyboardOpen: false,
    viewportHeight: 0,
    viewportOffsetTop: 0,
  });
  const baselineHeightRef = useRef(0);
  const lastOrientationWidthRef = useRef(0);
  const sawKeyboardShrinkRef = useRef(false);
  const onDismissedRef = useRef(onKeyboardDismissed);
  onDismissedRef.current = onKeyboardDismissed;

  useEffect(() => {
    if (!chatInputActive) {
      sawKeyboardShrinkRef.current = false;
    }
  }, [chatInputActive]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    function readViewport() {
      const vv = window.visualViewport;
      const width = vv ? vv.width : window.innerWidth;
      const height = Math.round(vv ? vv.height : window.innerHeight);
      const offsetTop = Math.round(vv ? vv.offsetTop : 0);

      // Desktop / large screens never use mobile keyboard split mode.
      if (width >= 1024) {
        baselineHeightRef.current = height;
        lastOrientationWidthRef.current = width;
        sawKeyboardShrinkRef.current = false;
        setState({ keyboardOpen: false, viewportHeight: height, viewportOffsetTop: 0 });
        return;
      }

      // Reset baseline when device rotates.
      if (
        baselineHeightRef.current === 0 ||
        Math.abs(width - lastOrientationWidthRef.current) > 80
      ) {
        baselineHeightRef.current = Math.max(height, window.innerHeight);
        lastOrientationWidthRef.current = width;
        sawKeyboardShrinkRef.current = false;
      } else if (!chatInputActive && height > baselineHeightRef.current) {
        baselineHeightRef.current = height;
      }

      if (!chatInputActive) {
        setState({ keyboardOpen: false, viewportHeight: height, viewportOffsetTop: 0 });
        return;
      }

      const heightDrop = baselineHeightRef.current - height;
      if (heightDrop > 100) {
        sawKeyboardShrinkRef.current = true;
      } else if (sawKeyboardShrinkRef.current && heightDrop < 60) {
        // User dismissed the Android soft keyboard while the input stayed focused.
        sawKeyboardShrinkRef.current = false;
        setState({ keyboardOpen: false, viewportHeight: height, viewportOffsetTop: 0 });
        onDismissedRef.current?.();
        return;
      }

      setState({
        keyboardOpen: true,
        viewportHeight: height,
        viewportOffsetTop: offsetTop,
      });
    }

    readViewport();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", readViewport);
    vv?.addEventListener("scroll", readViewport);
    window.addEventListener("resize", readViewport);

    return () => {
      vv?.removeEventListener("resize", readViewport);
      vv?.removeEventListener("scroll", readViewport);
      window.removeEventListener("resize", readViewport);
    };
  }, [chatInputActive]);

  return state;
}
