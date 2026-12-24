import { useCallback, useRef, useState } from 'react';
import type React from 'react';

interface UseLongPressOptions {
  disabled?: boolean;
  thresholdMs?: number;
  moveTolerancePx?: number;
  onLongPress: () => void;
  onShortClick: () => void;
}

/**
 * 移动端长按（默认 400ms）+ 桌面端长按/右键触发排除选项。
 * - 自动过滤手指滑动（> 10px 时取消长按判定，不干扰页面滚动）
 * - 长按触发后自动拦截后续 click，避免误选该选项
 * - 支持 Android 轻微触觉反馈（navigator.vibrate）
 */
export function useLongPressOption({
  disabled = false,
  thresholdMs = 400,
  moveTolerancePx = 10,
  onLongPress,
  onShortClick,
}: UseLongPressOptions) {
  const [isPressing, setIsPressing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef(false);
  const movedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsPressing(false);
    startPointRef.current = null;
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (disabled) return;
      // Only track primary mouse button or touch/pen
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      longPressFiredRef.current = false;
      movedRef.current = false;
      startPointRef.current = { x: e.clientX, y: e.clientY };
      setIsPressing(true);

      timerRef.current = window.setTimeout(() => {
        longPressFiredRef.current = true;
        setIsPressing(false);
        timerRef.current = null;
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate(18);
          } catch {
            // ignore on unsupported platforms
          }
        }
        onLongPress();
      }, thresholdMs);
    },
    [disabled, onLongPress, thresholdMs],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (!startPointRef.current) return;
      const dx = Math.abs(e.clientX - startPointRef.current.x);
      const dy = Math.abs(e.clientY - startPointRef.current.y);
      if (dx > moveTolerancePx || dy > moveTolerancePx) {
        movedRef.current = true;
        clearTimer();
      }
    },
    [clearTimer, moveTolerancePx],
  );

  const onPointerUp = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const onPointerCancel = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const onContextMenu = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      if (disabled) return;
      e.preventDefault();
      clearTimer();
      // Prevent double trigger if touch long-press already fired right before contextmenu
      if (longPressFiredRef.current) {
        longPressFiredRef.current = false;
        return;
      }
      onLongPress();
    },
    [clearTimer, disabled, onLongPress],
  );

  const onClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      if (disabled) return;
      if (longPressFiredRef.current || movedRef.current) {
        e.preventDefault();
        e.stopPropagation();
        longPressFiredRef.current = false;
        movedRef.current = false;
        return;
      }
      onShortClick();
    },
    [disabled, onShortClick],
  );

  return {
    isPressing,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerLeave: onPointerUp,
      onPointerCancel,
      onContextMenu,
      onClick,
    },
  };
}
