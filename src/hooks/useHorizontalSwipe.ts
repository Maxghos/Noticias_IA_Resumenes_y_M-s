import { useEffect, useRef } from 'react';

interface HorizontalSwipeOptions {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  enabled?: boolean;
  thresholdPx?: number;
  edgeGuardPx?: number;
}

export function useHorizontalSwipe<T extends HTMLElement>({
  onSwipeLeft,
  onSwipeRight,
  enabled = true,
  thresholdPx = 64,
  edgeGuardPx = 24,
}: HorizontalSwipeOptions) {
  const ref = useRef<T | null>(null);
  const callbacksRef = useRef({ onSwipeLeft, onSwipeRight });
  callbacksRef.current = { onSwipeLeft, onSwipeRight };

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let tracking = false;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        tracking = false;
        return;
      }
      const touch = e.touches[0];
      const viewportW = typeof window !== 'undefined' ? window.innerWidth : 9999;

      // Preserve Android system edge back gesture
      if (touch.clientX < edgeGuardPx || touch.clientX > viewportW - edgeGuardPx) {
        tracking = false;
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          '[data-horizontal-scroll="true"], input, textarea, select, [role="slider"]'
        )
      ) {
        tracking = false;
        return;
      }

      startX = touch.clientX;
      startY = touch.clientY;
      startTime = Date.now();
      tracking = true;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!tracking || e.changedTouches.length !== 1) {
        tracking = false;
        return;
      }
      tracking = false;

      const dt = Date.now() - startTime;
      if (dt > 650) return;

      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (Math.abs(dx) < thresholdPx) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.7) return;

      if (dx < 0) {
        callbacksRef.current.onSwipeLeft?.();
      } else {
        callbacksRef.current.onSwipeRight?.();
      }
    };

    const handleTouchCancel = () => {
      tracking = false;
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchCancel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, [enabled, thresholdPx, edgeGuardPx]);

  return ref;
}

export function useHorizontalDragScroll<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let isDown = false;
    let startX = 0;
    let startScrollLeft = 0;
    let dragged = false;

    const handlePointerDown = (e: PointerEvent) => {
      // Never intercept touch or pen scrolling
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      isDown = true;
      dragged = false;
      startX = e.clientX;
      startScrollLeft = el.scrollLeft;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!isDown || e.pointerType !== 'mouse') return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 8) {
        dragged = true;
      }
      if (dragged) {
        el.scrollLeft = startScrollLeft - dx;
      }
    };

    const handlePointerEnd = () => {
      if (!isDown) return;
      isDown = false;
      if (dragged) {
        window.setTimeout(() => {
          dragged = false;
        }, 40);
      }
    };

    const handleClickCapture = (e: MouseEvent) => {
      if (dragged) {
        e.preventDefault();
        e.stopPropagation();
        dragged = false;
      }
    };

    el.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    el.addEventListener('click', handleClickCapture, true);

    return () => {
      el.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
      el.removeEventListener('click', handleClickCapture, true);
    };
  }, []);

  return ref;
}
