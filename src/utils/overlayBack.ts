type OverlayEntry = {
  id: string;
  onBack: () => void;
};

let nextOverlaySeq = 1;
const overlayStack: OverlayEntry[] = [];

function stripOverlayState(state: unknown): Record<string, unknown> {
  if (!state || typeof state !== 'object') return {};
  const copy = { ...(state as Record<string, unknown>) };
  delete copy.conectOverlayId;
  delete copy.conectOverlayName;
  return copy;
}

/**
 * Consume the topmost registered modal/sheet back handler on a `popstate` event.
 * Returns `true` if an overlay handled the back press (so app-level navigation should skip it).
 */
export function consumeTopOverlayBack(): boolean {
  const entry = overlayStack.pop();
  if (!entry) return false;
  entry.onBack();
  return true;
}

/**
 * Register a modal/sheet with browser & Android hardware Back history.
 * Returns helpers for user-initiated close (`closeWithBack`) and navigation-out (`dismissWithoutBack`).
 */
export function registerOverlayBack(onClose: () => void, overlayName: string) {
  const id = `${overlayName}-${nextOverlaySeq++}-${Date.now()}`;
  let closed = false;
  let fallbackTimer: number | null = null;

  const clearFallback = () => {
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  };

  const removeFromStack = () => {
    const idx = overlayStack.findIndex((item) => item.id === id);
    if (idx >= 0) overlayStack.splice(idx, 1);
  };

  const entry: OverlayEntry = {
    id,
    onBack: () => {
      if (closed) return;
      closed = true;
      clearFallback();
      onClose();
    },
  };

  overlayStack.push(entry);

  try {
    const baseState = stripOverlayState(window.history.state);
    window.history.pushState(
      { ...baseState, conectOverlayId: id, conectOverlayName: overlayName },
      ''
    );
  } catch {
    // Ignore history restrictions in sandboxed environments
  }

  const closeWithBack = () => {
    if (closed) return;
    if (window.history.state?.conectOverlayId === id) {
      // Fallback in case a restricted iframe suppresses history.back() popstate
      fallbackTimer = window.setTimeout(() => {
        if (closed) return;
        closed = true;
        removeFromStack();
        try {
          if (window.history.state?.conectOverlayId === id) {
            window.history.replaceState(stripOverlayState(window.history.state), '');
          }
        } catch {
          // Ignore history errors
        }
        onClose();
      }, 180);
      try {
        window.history.back();
        return;
      } catch {
        clearFallback();
      }
    }
    closed = true;
    removeFromStack();
    onClose();
  };

  const dismissWithoutBack = () => {
    if (closed) return;
    closed = true;
    clearFallback();
    removeFromStack();
    try {
      if (window.history.state?.conectOverlayId === id) {
        window.history.replaceState(stripOverlayState(window.history.state), '');
      }
    } catch {
      // Ignore history errors
    }
  };

  return {
    closeWithBack,
    dismissWithoutBack,
    unregister: dismissWithoutBack,
  };
}
