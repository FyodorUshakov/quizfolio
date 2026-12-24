import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

interface UseSwipeNavigationOptions {
  disabled?: boolean;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  thresholdPx?: number;
  velocityThreshold?: number;
}

export type SwipeEnterDirection = 'left' | 'right' | null;

const EDGE_GUARD_PX = 18;
const LOCK_DISTANCE_PX = 14;
const MAX_DRAG_OFFSET_PX = 84;
const MAX_EDGE_RESISTANCE_PX = 26;

function isInteractiveTextTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('textarea, input, select, [contenteditable="true"]'));
}

/**
 * 触控/手写笔左右滑动切题手势（向左滑 -> 下一题，向右滑 -> 上一题）。
 * - 仅响应 touch / pen，不影响桌面端鼠标划选题目与解析文字
 * - 自动避让系统边缘返回手势、输入框、多指缩放及纵向页面滚动
 * - 水平拖动触发后自动吞掉随后的 click，防止误触选项按钮
 */
export function useSwipeNavigation({
  disabled = false,
  canPrev,
  canNext,
  onPrev,
  onNext,
  thresholdPx = 56,
  velocityThreshold = 0.45,
}: UseSwipeNavigationOptions) {
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [enterDir, setEnterDir] = useState<SwipeEnterDirection>(null);

  const activePointersRef = useRef<Set<number>>(new Set());
  const gestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    lastX: number;
    axis: 'undecided' | 'horizontal' | 'vertical';
  } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const enterTimerRef = useRef<number | null>(null);

  const resetGesture = useCallback(() => {
    gestureRef.current = null;
    setIsDragging(false);
    setDragOffsetX(0);
  }, []);

  useEffect(() => {
    return () => {
      if (enterTimerRef.current !== null) {
        window.clearTimeout(enterTimerRef.current);
      }
    };
  }, []);

  const triggerEnterAnimation = useCallback((dir: SwipeEnterDirection) => {
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
    }
    setEnterDir(dir);
    enterTimerRef.current = window.setTimeout(() => {
      setEnterDir(null);
      enterTimerRef.current = null;
    }, 220);
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (disabled) return;
      if (e.pointerType === 'mouse') return;

      activePointersRef.current.add(e.pointerId);
      if (activePointersRef.current.size > 1) {
        resetGesture();
        return;
      }

      if (isInteractiveTextTarget(e.target)) return;

      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 0;
      if (viewportW > 0 && (e.clientX < EDGE_GUARD_PX || e.clientX > viewportW - EDGE_GUARD_PX)) {
        return;
      }

      gestureRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        lastX: e.clientX,
        axis: 'undecided',
      };
    },
    [disabled, resetGesture],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;
      if (activePointersRef.current.size > 1) {
        resetGesture();
        return;
      }

      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      g.lastX = e.clientX;

      if (g.axis === 'undecided') {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absY >= 12 && absY >= absX) {
          g.axis = 'vertical';
          return;
        }
        if (absX >= LOCK_DISTANCE_PX && absX > absY * 1.25) {
          g.axis = 'horizontal';
          setIsDragging(true);
        } else {
          return;
        }
      }

      if (g.axis !== 'horizontal') return;

      const movingToNext = dx < 0;
      const canMove = movingToNext ? canNext : canPrev;
      const clamped = canMove
        ? Math.max(-MAX_DRAG_OFFSET_PX, Math.min(MAX_DRAG_OFFSET_PX, dx * 0.55))
        : Math.max(-MAX_EDGE_RESISTANCE_PX, Math.min(MAX_EDGE_RESISTANCE_PX, dx * 0.2));
      setDragOffsetX(clamped);
    },
    [canNext, canPrev, resetGesture],
  );

  const finishPointer = useCallback(
    (e: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
      activePointersRef.current.delete(e.pointerId);
      const g = gestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;

      const dx = (cancelled ? g.lastX : e.clientX) - g.startX;
      const elapsed = Math.max(1, performance.now() - g.startTime);
      const velocity = dx / elapsed;
      const wasHorizontal = g.axis === 'horizontal';

      resetGesture();

      if (wasHorizontal) {
        suppressClickUntilRef.current = Date.now() + 350;
      }

      if (cancelled || !wasHorizontal) return;

      const isLeftSwipe = dx <= -thresholdPx || (dx <= -28 && velocity <= -velocityThreshold);
      const isRightSwipe = dx >= thresholdPx || (dx >= 28 && velocity >= velocityThreshold);

      if (isLeftSwipe && canNext) {
        triggerEnterAnimation('left');
        onNext();
      } else if (isRightSwipe && canPrev) {
        triggerEnterAnimation('right');
        onPrev();
      }
    },
    [canNext, canPrev, onNext, onPrev, resetGesture, thresholdPx, triggerEnterAnimation, velocityThreshold],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLElement>) => finishPointer(e, false),
    [finishPointer],
  );

  const onPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLElement>) => finishPointer(e, true),
    [finishPointer],
  );

  const onClickCapture = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (Date.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  return {
    dragOffsetX,
    isDragging,
    enterDir,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onClickCapture,
    },
  };
}
