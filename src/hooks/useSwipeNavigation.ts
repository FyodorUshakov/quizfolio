import { useCallback, useEffect, useRef, useState } from 'react';

interface UseSwipeNavigationOptions {
  disabled?: boolean;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onBoundary?: (edge: 'first' | 'last') => void;
  thresholdPx?: number;
  velocityThreshold?: number;
}

export type SwipeEnterDirection = 'left' | 'right' | null;

const EDGE_GUARD_PX = 14;
const LOCK_DISTANCE_PX = 12;
const MAX_DRAG_OFFSET_PX = 160;
const MAX_EDGE_RESISTANCE_PX = 36;
const WHEEL_COOLDOWN_MS = 420;

function isInteractiveTextTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('textarea, input, select, [contenteditable="true"]'));
}

function hasHorizontalScrollableAncestor(target: EventTarget | null): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== document.body) {
    if (el.scrollWidth > el.clientWidth + 4) {
      const style = window.getComputedStyle(el);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * 全局全屏左右滑动切题（医考帮风格）：
 * - 在窗口级监听 touchstart / touchmove / touchend，屏幕任意位置（含 iPad 左右留白区与底部空白区）均可滑动
 * - 向左滑 -> 下一题，向右滑 -> 上一题；首尾边界提供阻尼回弹与提示
 * - 水平锁定后调用 preventDefault 防止页面抖动，并拦截随后的 click，杜绝误选选项
 * - 同时支持触控板双指横向轻扫（wheel deltaX）
 * - 自动避让系统边缘返回、多指缩放、纵向滚动及主观题输入框
 */
export function useSwipeNavigation({
  disabled = false,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onBoundary,
  thresholdPx = 44,
  velocityThreshold = 0.35,
}: UseSwipeNavigationOptions) {
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [enterDir, setEnterDir] = useState<SwipeEnterDirection>(null);

  const latestRef = useRef({
    disabled,
    canPrev,
    canNext,
    onPrev,
    onNext,
    onBoundary,
    thresholdPx,
    velocityThreshold,
  });
  latestRef.current = {
    disabled,
    canPrev,
    canNext,
    onPrev,
    onNext,
    onBoundary,
    thresholdPx,
    velocityThreshold,
  };

  const gestureRef = useRef<{
    touchId: number;
    startX: number;
    startY: number;
    startTime: number;
    lastX: number;
    axis: 'undecided' | 'horizontal' | 'vertical';
  } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const enterTimerRef = useRef<number | null>(null);
  const wheelLockUntilRef = useRef(0);
  const wheelAccumRef = useRef(0);
  const wheelResetTimerRef = useRef<number | null>(null);

  const resetGesture = useCallback(() => {
    gestureRef.current = null;
    setIsDragging(false);
    setDragOffsetX(0);
  }, []);

  const triggerEnterAnimation = useCallback((dir: SwipeEnterDirection) => {
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
    }
    setEnterDir(dir);
    enterTimerRef.current = window.setTimeout(() => {
      setEnterDir(null);
      enterTimerRef.current = null;
    }, 230);
  }, []);

  useEffect(() => {
    if (disabled) {
      resetGesture();
    }
  }, [disabled, resetGesture]);

  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      const cfg = latestRef.current;
      if (cfg.disabled) return;

      if (e.touches.length !== 1) {
        resetGesture();
        return;
      }

      if (isInteractiveTextTarget(e.target) || hasHorizontalScrollableAncestor(e.target)) {
        return;
      }

      const t = e.touches[0];
      const viewportW = window.innerWidth;
      if (viewportW > 0 && (t.clientX < EDGE_GUARD_PX || t.clientX > viewportW - EDGE_GUARD_PX)) {
        return;
      }

      gestureRef.current = {
        touchId: t.identifier,
        startX: t.clientX,
        startY: t.clientY,
        startTime: performance.now(),
        lastX: t.clientX,
        axis: 'undecided',
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g) return;

      if (e.touches.length !== 1) {
        resetGesture();
        return;
      }

      let t: Touch | null = null;
      for (let i = 0; i < e.touches.length; i += 1) {
        if (e.touches[i].identifier === g.touchId) {
          t = e.touches[i];
          break;
        }
      }
      if (!t) return;

      const dx = t.clientX - g.startX;
      const dy = t.clientY - g.startY;
      g.lastX = t.clientX;

      if (g.axis === 'undecided') {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absY >= 12 && absY >= absX) {
          g.axis = 'vertical';
          return;
        }
        if (absX >= LOCK_DISTANCE_PX && absX > absY * 1.15) {
          g.axis = 'horizontal';
          setIsDragging(true);
        } else {
          return;
        }
      }

      if (g.axis !== 'horizontal') return;

      if (e.cancelable) {
        e.preventDefault();
      }

      const cfg = latestRef.current;
      const movingToNext = dx < 0;
      const canMove = movingToNext ? cfg.canNext : cfg.canPrev;
      const offset = canMove
        ? Math.max(-MAX_DRAG_OFFSET_PX, Math.min(MAX_DRAG_OFFSET_PX, dx * 0.85))
        : Math.max(-MAX_EDGE_RESISTANCE_PX, Math.min(MAX_EDGE_RESISTANCE_PX, dx * 0.24));
      setDragOffsetX(offset);
    };

    const finishTouch = (e: TouchEvent, cancelled: boolean) => {
      const g = gestureRef.current;
      if (!g) return;

      let endX = g.lastX;
      if (!cancelled) {
        for (let i = 0; i < e.changedTouches.length; i += 1) {
          if (e.changedTouches[i].identifier === g.touchId) {
            endX = e.changedTouches[i].clientX;
            break;
          }
        }
      }

      const dx = endX - g.startX;
      const elapsed = Math.max(1, performance.now() - g.startTime);
      const velocity = dx / elapsed;
      const wasHorizontal = g.axis === 'horizontal';

      resetGesture();

      if (wasHorizontal) {
        suppressClickUntilRef.current = Date.now() + 400;
      }

      if (cancelled || !wasHorizontal) return;

      const cfg = latestRef.current;
      const isLeftSwipe =
        dx <= -cfg.thresholdPx || (dx <= -22 && velocity <= -cfg.velocityThreshold);
      const isRightSwipe =
        dx >= cfg.thresholdPx || (dx >= 22 && velocity >= cfg.velocityThreshold);

      if (isLeftSwipe) {
        if (cfg.canNext) {
          triggerEnterAnimation('left');
          cfg.onNext();
        } else {
          cfg.onBoundary?.('last');
        }
      } else if (isRightSwipe) {
        if (cfg.canPrev) {
          triggerEnterAnimation('right');
          cfg.onPrev();
        } else {
          cfg.onBoundary?.('first');
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => finishTouch(e, false);
    const onTouchCancel = (e: TouchEvent) => finishTouch(e, true);

    const onClickCapture = (e: MouseEvent) => {
      if (Date.now() < suppressClickUntilRef.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onWheel = (e: WheelEvent) => {
      const cfg = latestRef.current;
      if (cfg.disabled) return;
      if (isInteractiveTextTarget(e.target) || hasHorizontalScrollableAncestor(e.target)) {
        return;
      }
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      if (absX < 8 || absX <= absY * 1.8) return;

      const now = Date.now();
      if (now < wheelLockUntilRef.current) return;

      wheelAccumRef.current += e.deltaX;
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
        wheelResetTimerRef.current = null;
      }, 160);

      if (wheelAccumRef.current >= 65) {
        wheelAccumRef.current = 0;
        wheelLockUntilRef.current = now + WHEEL_COOLDOWN_MS;
        if (cfg.canNext) {
          triggerEnterAnimation('left');
          cfg.onNext();
        } else {
          cfg.onBoundary?.('last');
        }
      } else if (wheelAccumRef.current <= -65) {
        wheelAccumRef.current = 0;
        wheelLockUntilRef.current = now + WHEEL_COOLDOWN_MS;
        if (cfg.canPrev) {
          triggerEnterAnimation('right');
          cfg.onPrev();
        } else {
          cfg.onBoundary?.('first');
        }
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });
    window.addEventListener('click', onClickCapture, true);
    window.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
      window.removeEventListener('click', onClickCapture, true);
      window.removeEventListener('wheel', onWheel);
      if (enterTimerRef.current !== null) {
        window.clearTimeout(enterTimerRef.current);
      }
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
    };
  }, [resetGesture, triggerEnterAnimation]);

  return {
    dragOffsetX,
    isDragging,
    enterDir,
  };
}
