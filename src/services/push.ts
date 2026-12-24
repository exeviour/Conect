import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

const DEVICE_ID_KEY = 'conect_push_device_id';

let cachedPublicKey: string | null = null;
let keyFetched = false;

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

export async function fetchVapidPublicKey(): Promise<string | null> {
  if (keyFetched) return cachedPublicKey;
  try {
    const res = await fetch('/api/push', { method: 'GET' });
    if (!res.ok) return null;
    const data = (await res.json()) as { configured?: boolean; publicKey?: string };
    keyFetched = true;
    cachedPublicKey = data.configured && data.publicKey ? data.publicKey : null;
    return cachedPublicKey;
  } catch {
    return null;
  }
}

export async function registerPushSubscription(uid: string): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window) ||
    Notification.permission !== 'granted'
  ) {
    return false;
  }

  const user = auth.currentUser;
  if (!user || user.uid !== uid) return false;

  try {
    const publicKey = await fetchVapidPublicKey();
    if (!publicKey) return false;

    const reg = await navigator.serviceWorker.ready;
    if (!reg.pushManager) return false;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const appServerKey = urlBase64ToUint8Array(publicKey);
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

    if (!res.ok) return false;
    const data = (await res.json()) as { deviceId?: string; sealedSub?: string };
    if (!data.deviceId || !data.sealedSub) return false;

    await setDoc(doc(db, 'pushTargets', uid, 'devices', data.deviceId), {
      ownerId: uid,
      sealedSub: data.sealedSub,
      updatedAt: serverTimestamp(),
    });

    try {
      localStorage.setItem(DEVICE_ID_KEY, data.deviceId);
    } catch {
      // Ignore storage errors
    }
    return true;
  } catch {
    return false;
  }
}

export async function unregisterPushSubscription(uid: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const deviceId = localStorage.getItem(DEVICE_ID_KEY);
    if (deviceId) {
      await deleteDoc(doc(db, 'pushTargets', uid, 'devices', deviceId));
      localStorage.removeItem(DEVICE_ID_KEY);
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
  targetUid: string;
  kind: 'call' | 'message' | 'friend_request';
  video?: boolean;
  preview?: string;
  callId?: string;
}): void {
  const user = auth.currentUser;
  if (!user || !params.targetUid || params.targetUid === user.uid) return;

  void (async () => {
    try {
      const idToken = await user.getIdToken();
      await fetch('/api/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'send',
          targetUid: params.targetUid,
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
