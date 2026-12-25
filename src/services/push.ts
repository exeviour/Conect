import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

const DEVICE_ID_KEY = 'conect_push_device_id';
const DEVICE_UID_KEY = 'conect_push_device_uid';

export type PushSyncStatus =
  | 'subscribed'
  | 'unconfigured'
  | 'unsupported'
  | 'denied'
  | 'sw_unavailable'
  | 'error';

let cachedPublicKey: string | null = null;

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function keysEqual(existing: ArrayBuffer | null | undefined, expected: Uint8Array): boolean {
  if (!existing) return false;
  const view = new Uint8Array(existing);
  if (view.length !== expected.length) return false;
  for (let i = 0; i < view.length; i += 1) {
    if (view[i] !== expected[i]) return false;
  }
  return true;
}

async function waitForServiceWorkerReady(
  timeoutMs = 6000
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing?.active) return existing;
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => {
        window.setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  }
}

export async function fetchVapidPublicKey(force = false): Promise<{
  publicKey: string | null;
  configured: boolean;
}> {
  if (cachedPublicKey && !force) {
    return { publicKey: cachedPublicKey, configured: true };
  }
  try {
    const res = await fetch('/api/push', { method: 'GET', cache: 'no-store' });
    if (!res.ok) return { publicKey: null, configured: false };
    const data = (await res.json()) as { configured?: boolean; publicKey?: string };
    if (data.configured && data.publicKey) {
      cachedPublicKey = data.publicKey;
      return { publicKey: cachedPublicKey, configured: true };
    }
    cachedPublicKey = null;
    return { publicKey: null, configured: false };
  } catch {
    return { publicKey: null, configured: false };
  }
}

export async function registerPushSubscription(
  uid: string,
  options?: { force?: boolean }
): Promise<PushSyncStatus> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return 'unsupported';
  }
  if (Notification.permission !== 'granted') {
    return 'denied';
  }

  const user = auth.currentUser;
  if (!user || user.uid !== uid) return 'error';

  try {
    const { publicKey, configured } = await fetchVapidPublicKey(Boolean(options?.force));
    if (!configured || !publicKey) return 'unconfigured';

    const reg = await waitForServiceWorkerReady(6000);
    if (!reg || !reg.pushManager) return 'sw_unavailable';

    const appServerKey = urlBase64ToUint8Array(publicKey);
    let sub = await reg.pushManager.getSubscription();

    // If an old subscription exists from rotated/different VAPID keys, replace it cleanly.
    if (sub && !keysEqual(sub.options?.applicationServerKey, appServerKey)) {
      try {
        await sub.unsubscribe();
      } catch {
        // Proceed to re-subscribe
      }
      sub = null;
    }

    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
    }

    const idToken = await user.getIdToken();
    const res = await fetch('/api/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        action: 'seal',
        subscription: sub.toJSON(),
      }),
    });

    if (!res.ok) return 'error';
    const data = (await res.json()) as { deviceId?: string; sealedSub?: string };
    if (!data.deviceId || !data.sealedSub) return 'error';

    // Remove previous account's device doc pointer if account changed on this device.
    try {
      const prevUid = localStorage.getItem(DEVICE_UID_KEY);
      const prevId = localStorage.getItem(DEVICE_ID_KEY);
      if (prevUid && prevId && (prevUid !== uid || prevId !== data.deviceId)) {
        if (prevUid === uid) {
          await deleteDoc(doc(db, 'pushTargets', uid, 'devices', prevId)).catch(() => {});
        }
      }
    } catch {
      // Ignore cleanup errors
    }

    await setDoc(doc(db, 'pushTargets', uid, 'devices', data.deviceId), {
      ownerId: uid,
      sealedSub: data.sealedSub,
      updatedAt: serverTimestamp(),
    });

    try {
      localStorage.setItem(DEVICE_ID_KEY, data.deviceId);
      localStorage.setItem(DEVICE_UID_KEY, uid);
    } catch {
      // Ignore storage errors
    }
    return 'subscribed';
  } catch {
    return 'error';
  }
}

export async function unregisterPushSubscription(uid: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const deviceId = localStorage.getItem(DEVICE_ID_KEY);
    if (deviceId) {
      await deleteDoc(doc(db, 'pushTargets', uid, 'devices', deviceId));
      localStorage.removeItem(DEVICE_ID_KEY);
      localStorage.removeItem(DEVICE_UID_KEY);
    }
  } catch {
    // Ignore cleanup errors
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) await sub.unsubscribe();
    }
  } catch {
    // Ignore
  }
}

export function sendPushAlert(params: {
  targetUid?: string;
  groupId?: string;
  kind: 'call' | 'message' | 'group_message' | 'friend_request' | 'friend_accepted';
  video?: boolean;
  preview?: string;
  callId?: string;
}): void {
  const user = auth.currentUser;
  if (!user) return;
  if (params.kind === 'group_message') {
    if (!params.groupId) return;
  } else if (!params.targetUid || params.targetUid === user.uid) {
    return;
  }

  void (async () => {
    try {
      const idToken = await user.getIdToken();
      await fetch('/api/push', {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'send',
          targetUid: params.targetUid,
          groupId: params.groupId,
          kind: params.kind,
          video: params.video,
          preview: params.preview,
          callId: params.callId,
        }),
      });
    } catch {
      // Never block calls, messages, or friend requests if push fails
    }
  })();
}
