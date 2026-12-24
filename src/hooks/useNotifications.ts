import { useCallback, useEffect, useState } from 'react';
import { registerPushSubscription, unregisterPushSubscription } from '../services/push';

const PREF_KEY = 'conect_notifications_enabled';

type PermState = NotificationPermission | 'unsupported';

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

  useEffect(() => {
    setPermission(getInitialPermission());
  }, []);

  // Keep this device's Web Push subscription synced with Firestore when enabled
  useEffect(() => {
    if (!uid || !enabled || permission !== 'granted') return;
    void registerPushSubscription(uid);
  }, [uid, enabled, permission]);

  const persistEnabled = useCallback((value: boolean) => {
    setEnabled(value);
    try {
      localStorage.setItem(PREF_KEY, value ? '1' : '0');
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const toggleNotifications = useCallback(async (): Promise<'enabled' | 'disabled' | 'denied' | 'unsupported'> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    if (enabled && Notification.permission === 'granted') {
      persistEnabled(false);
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
        if (uid) void registerPushSubscription(uid);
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
      extra?: { requireInteraction?: boolean; vibrate?: number[] }
    ) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (!enabled || Notification.permission !== 'granted') return;

      const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: tag || 'conect-alert',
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
    enabled: enabled && permission === 'granted',
    supported: permission !== 'unsupported',
    toggleNotifications,
    showSystemNotification,
  };
}
