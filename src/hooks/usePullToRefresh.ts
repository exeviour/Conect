import { useRef, useState, type RefObject, type TouchEvent } from 'react';

interface UsePullToRefreshOptions {
  scrollRef: RefObject<HTMLElement | null>;
  enabled?: boolean;
  refreshing: boolean;
  onRefresh: () => void | Promise<void>;
}

const TRIGGER_THRESHOLD = 56;
const MAX_PULL = 84;
const START_DEADZONE = 12;

export function usePullToRefresh({
  scrollRef,
  enabled = true,
  refreshing,
  onRefresh,
}: UsePullToRefreshOptions) {
  const startYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);
  const [pullDistance, setPullDistance] = useState(0);

  const onTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (!enabled || refreshing || e.touches.length !== 1) return;
    const el = scrollRef.current;
    if (!el || el.scrollTop > 1) {
      startYRef.current = null;
      return;
    }
    startYRef.current = e.touches[0].clientY;
    pullingRef.current = false;
  };

  const onTouchMove = (e: TouchEvent<HTMLElement>) => {
    if (!enabled || refreshing || startYRef.current === null || e.touches.length !== 1) return;
    const el = scrollRef.current;
    if (!el || el.scrollTop > 1) {
      startYRef.current = null;
      if (pullDistance !== 0) setPullDistance(0);
      return;
    }
    const dy = e.touches[0].clientY - startYRef.current;
    if (dy <= START_DEADZONE) {
      if (pullDistance !== 0) setPullDistance(0);
      return;
    }
    pullingRef.current = true;
    setPullDistance(Math.min(MAX_PULL, (dy - START_DEADZONE) * 0.45));
  };

  const onTouchEnd = () => {
    const shouldRefresh = pullingRef.current && pullDistance >= TRIGGER_THRESHOLD;
    startYRef.current = null;
    pullingRef.current = false;
    setPullDistance(0);
    if (shouldRefresh && !refreshing) {
      void onRefresh();
    }
  };

  return {
    pullDistance,
    readyToRefresh: pullDistance >= TRIGGER_THRESHOLD,
    handlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel: onTouchEnd,
    },
  };
}
