import { useCallback, useEffect, useState } from 'react';
import {
  registerPushSubscription,
  unregisterPushSubscription,
  type PushSyncStatus,
} from '../services/push';

const PREF_KEY = 'conect_notifications_enabled';

type PermState = NotificationPermission | 'unsupported';
export type ToggleNotificationsResult =
  | 'enabled'
  | 'enabled_foreground'
  | 'enabled_retry'
  | 'disabled'
  | 'denied'
  | 'unsupported';

function getInitialPermission(): PermState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

function getInitialEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = localStorage.getItem(PREF_KEY);
    if (saved !== null) return saved === '1';
    return 'Notification' in window && Notification.permission === 'granted';
  } catch {
    return false;
  }
}

export function useNotifications(uid?: string) {
  const [permission, setPermission] = useState<PermState>(getInitialPermission);
  const [enabled, setEnabled] = useState<boolean>(getInitialEnabled);
  const [pushStatus, setPushStatus] = useState<PushSyncStatus | null>(null);

  useEffect(() => {
    setPermission(getInitialPermission());
  }, []);

  // Keep this device's Web Push subscription synced with Firestore on mount, resume, online, and key rotation
  useEffect(() => {
    if (!uid || !enabled || permission !== 'granted') return;
    let cancelled = false;
    let retryTimer: number | null = null;

    const sync = async (force = false, attempt = 0) => {
      const status = await registerPushSubscription(uid, { force });
      if (cancelled) return;
      setPushStatus(status);
      if ((status === 'error' || status === 'sw_unavailable') && attempt < 2) {
        retryTimer = window.setTimeout(() => {
          void sync(false, attempt + 1);
        }, attempt === 0 ? 2500 : 8000);
      }
    };

    void sync();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void sync();
      }
    };
    const handleOnline = () => {
      void sync();
    };
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'conect-push-rotated') {
        void sync(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [uid, enabled, permission]);

  const persistEnabled = useCallback((value: boolean) => {
    setEnabled(value);
    try {
      localStorage.setItem(PREF_KEY, value ? '1' : '0');
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const toggleNotifications = useCallback(async (): Promise<ToggleNotificationsResult> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    if (enabled && Notification.permission === 'granted') {
      persistEnabled(false);
      setPushStatus(null);
      if (uid) void unregisterPushSubscription(uid);
      return 'disabled';
    }
    try {
      const result =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        persistEnabled(true);
        if (uid) {
          const status = await registerPushSubscription(uid, { force: true });
          setPushStatus(status);
          if (status === 'subscribed') return 'enabled';
          if (status === 'unconfigured') return 'enabled_foreground';
          if (status === 'sw_unavailable' || status === 'error') return 'enabled_retry';
        }
        return 'enabled';
      }
      persistEnabled(false);
      return 'denied';
    } catch {
      return 'denied';
    }
  }, [enabled, persistEnabled, uid]);

  const showSystemNotification = useCallback(
    async (
      title: string,
      body: string,
      tag?: string,
      extra?: { requireInteraction?: boolean; vibrate?: number[]; url?: string }
    ) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (!enabled || Notification.permission !== 'granted') return;

      const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
        body,
        icon: '/pwa-192x192.png',
        badge: '/badge-96x96.png',
        tag: tag || 'conect-alert',
        data: { url: extra?.url || '/' },
        ...(extra?.requireInteraction ? { requireInteraction: true, renotify: true } : {}),
        ...(extra?.vibrate ? { vibrate: extra.vibrate } : {}),
      };

      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && typeof reg.showNotification === 'function') {
            await reg.showNotification(title, options);
            return;
          }
        }
        new Notification(title, options);
      } catch {
        // Ignore if browser blocks notifications in this context
      }
    },
    [enabled]
  );

  return {
    permission,
    pushStatus,
    enabled: enabled && permission === 'granted',
    supported: permission !== 'unsupported',
    toggleNotifications,
    showSystemNotification,
  };
}
