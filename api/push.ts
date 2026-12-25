import crypto from 'node:crypto';
import { setVapidDetails, sendNotification, type PushSubscription } from 'web-push';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const FIREBASE_PROJECT_ID = 'gen-lang-client-0004233798';
const FIRESTORE_DATABASE_ID = 'ai-studio-pamwe-36e0f858-fbdd-45bb-bd7b-dde6bbf895a9';
const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents`;

const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

const SAFE_UID = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_ID = /^[a-zA-Z0-9_-]{1,128}$/;

interface SealRequestBody {
  action: 'seal';
  subscription: {
    endpoint?: string;
    keys?: {
      p256dh?: string;
      auth?: string;
    };
  };
}

interface SendRequestBody {
  action: 'send';
  targetUid?: string;
  groupId?: string;
  kind: 'call' | 'message' | 'group_message' | 'friend_request' | 'friend_accepted';
  video?: boolean;
  preview?: string;
  callId?: string;
}

type PushRequestBody = SealRequestBody | SendRequestBody;

function getVapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:zezayiexeviour83@gmail.com').trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
}

function deriveSealKey(privateKey: string): Buffer {
  return crypto.createHash('sha256').update(`conect-push-seal:${privateKey}`).digest();
}

function sealSubscription(uid: string, sub: PushSubscription, privateKey: string): string {
  const key = deriveSealKey(privateKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(uid, 'utf8'));
  const plaintext = Buffer.from(JSON.stringify(sub), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function unsealSubscription(uid: string, sealed: string, privateKey: string): PushSubscription | null {
  const parts = sealed.split('.');
  if (parts.length !== 3) return null;
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = deriveSealKey(privateKey);
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const data = Buffer.from(dataB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(uid, 'utf8'));
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as PushSubscription;
    if (
      !parsed ||
      typeof parsed.endpoint !== 'string' ||
      !parsed.endpoint.startsWith('https://') ||
      !parsed.keys?.p256dh ||
      !parsed.keys?.auth
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function verifyFirebaseBearerToken(request: Request): Promise<{ uid: string; token: string }> {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('AUTH_REQUIRED');
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new Error('AUTH_REQUIRED');
  }

  const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
    issuer: FIREBASE_ISSUER,
    audience: FIREBASE_PROJECT_ID,
    algorithms: ['RS256'],
  });

  const uid = typeof payload.sub === 'string' ? payload.sub : '';
  if (!SAFE_UID.test(uid)) {
    throw new Error('AUTH_INVALID');
  }
  return { uid, token };
}

function validateSubscription(input: SealRequestBody['subscription']): PushSubscription | null {
  if (!input || typeof input !== 'object') return null;
  const endpoint = typeof input.endpoint === 'string' ? input.endpoint.trim() : '';
  const p256dh = typeof input.keys?.p256dh === 'string' ? input.keys.p256dh.trim() : '';
  const auth = typeof input.keys?.auth === 'string' ? input.keys.auth.trim() : '';
  if (!endpoint || endpoint.length > 2048 || !p256dh || !auth) return null;
  if (p256dh.length > 256 || auth.length > 256) return null;
  try {
    const parsedUrl = new URL(endpoint);
    if (parsedUrl.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  return { endpoint, keys: { p256dh, auth } };
}

function sanitizeText(value: string, maxLen: number): string {
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, maxLen);
}

interface FirestoreFieldValue {
  stringValue?: string;
  arrayValue?: {
    values?: { stringValue?: string }[];
  };
}

interface FirestoreDoc {
  name?: string;
  fields?: Record<string, FirestoreFieldValue>;
}

async function fetchSenderDisplayName(uid: string, token: string): Promise<string> {
  try {
    const res = await fetch(`${FIRESTORE_BASE_URL}/profiles/${encodeURIComponent(uid)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return 'Someone';
    const doc = (await res.json()) as FirestoreDoc;
    const raw = doc.fields?.displayName?.stringValue || '';
    return sanitizeText(raw, 80) || 'Someone';
  } catch {
    return 'Someone';
  }
}

async function fetchGroupForPush(
  groupId: string,
  senderUid: string,
  token: string
): Promise<{ name: string; recipientUids: string[] } | null> {
  try {
    const res = await fetch(`${FIRESTORE_BASE_URL}/groups/${encodeURIComponent(groupId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const doc = (await res.json()) as FirestoreDoc;
    const rawName = doc.fields?.name?.stringValue || 'Group chat';
    const rawValues = doc.fields?.memberIds?.arrayValue?.values || [];
    const memberIds = rawValues
      .map((v) => v.stringValue || '')
      .filter((id) => SAFE_UID.test(id));
    if (!memberIds.includes(senderUid)) return null;
    const recipientUids = Array.from(new Set(memberIds.filter((id) => id !== senderUid))).slice(
      0,
      20
    );
    return {
      name: sanitizeText(rawName, 80) || 'Group chat',
      recipientUids,
    };
  } catch {
    return null;
  }
}

async function fetchTargetPushDocs(
  targetUid: string,
  token: string
): Promise<{ targetUid: string; deviceId: string; sealedSub: string }[]> {
  try {
    // Use :runQuery with ownerId == targetUid so Firestore's
    // `allow list: if isSignedIn() && existing().ownerId == uid;` rule approves the query.
    const res = await fetch(
      `${FIRESTORE_BASE_URL}/pushTargets/${encodeURIComponent(targetUid)}:runQuery`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'devices', allDescendants: false }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'ownerId' },
                op: 'EQUAL',
                value: { stringValue: targetUid },
              },
            },
            limit: 10,
          },
        }),
      }
    );
    if (!res.ok) {
      console.warn('fetchTargetPushDocs failed', { status: res.status });
      return [];
    }
    const rows = (await res.json()) as { document?: FirestoreDoc }[];
    if (!Array.isArray(rows)) return [];
    const out: { targetUid: string; deviceId: string; sealedSub: string }[] = [];
    for (const row of rows) {
      const doc = row?.document;
      if (!doc) continue;
      const sealedSub = doc.fields?.sealedSub?.stringValue || '';
      const nameParts = (doc.name || '').split('/');
      const deviceId = nameParts[nameParts.length - 1] || '';
      if (sealedSub && SAFE_ID.test(deviceId)) {
        out.push({ targetUid, deviceId, sealedSub });
      }
    }
    return out;
  } catch (err) {
    console.warn('fetchTargetPushDocs error', err instanceof Error ? err.message : 'unknown');
    return [];
  }
}

export async function GET(): Promise<Response> {
  const config = getVapidConfig();
  if (!config) {
    return Response.json({ configured: false, publicKey: '' });
  }
  return Response.json({ configured: true, publicKey: config.publicKey });
}

export async function POST(request: Request): Promise<Response> {
  const config = getVapidConfig();
  if (!config) {
    return Response.json(
      { error: 'Web Push VAPID keys are not configured yet.', configured: false },
      { status: 503 }
    );
  }

  let authInfo: { uid: string; token: string };
  try {
    authInfo = await verifyFirebaseBearerToken(request);
  } catch {
    return Response.json({ error: 'Sign in required.' }, { status: 401 });
  }

  let body: PushRequestBody;
  try {
    body = (await request.json()) as PushRequestBody;
  } catch {
    return Response.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  if (body.action === 'seal') {
    const sub = validateSubscription(body.subscription);
    if (!sub) {
      return Response.json({ error: 'Invalid push subscription.' }, { status: 400 });
    }
    const deviceId = crypto
      .createHash('sha256')
      .update(sub.endpoint)
      .digest('hex')
      .slice(0, 32);
    const sealedSub = sealSubscription(authInfo.uid, sub, config.privateKey);
    return Response.json({ deviceId, sealedSub });
  }

  if (body.action === 'send') {
    const validKinds = new Set([
      'call',
      'message',
      'group_message',
      'friend_request',
      'friend_accepted',
    ]);
    if (!validKinds.has(body.kind)) {
      return Response.json({ error: 'Invalid notification type.' }, { status: 400 });
    }

    let senderName = 'Someone';
    let payloadObj: {
      title: string;
      body: string;
      tag: string;
      url: string;
      kind: SendRequestBody['kind'];
      callId?: string;
      requireInteraction: boolean;
      vibrate: number[];
    };
    let targetDevices: { targetUid: string; deviceId: string; sealedSub: string }[] = [];

    if (body.kind === 'group_message') {
      const groupId = typeof body.groupId === 'string' ? body.groupId.trim() : '';
      if (!SAFE_ID.test(groupId)) {
        return Response.json({ error: 'Invalid group.' }, { status: 400 });
      }
      const [name, groupInfo] = await Promise.all([
        fetchSenderDisplayName(authInfo.uid, authInfo.token),
        fetchGroupForPush(groupId, authInfo.uid, authInfo.token),
      ]);
      senderName = name;
      if (!groupInfo || groupInfo.recipientUids.length === 0) {
        return Response.json({ sent: 0, failed: 0, expiredDeviceIds: [] });
      }
      const deviceLists = await Promise.all(
        groupInfo.recipientUids.map((uid) => fetchTargetPushDocs(uid, authInfo.token))
      );
      targetDevices = deviceLists.flat();
      const preview = sanitizeText(typeof body.preview === 'string' ? body.preview : '', 120);
      payloadObj = {
        title: groupInfo.name,
        body: `${senderName}: ${preview || 'Sent a message'}`,
        tag: `grp-${groupId}`,
        url: `/?tab=chat&group=${encodeURIComponent(groupId)}`,
        kind: 'group_message',
        requireInteraction: false,
        vibrate: [200, 100, 200],
      };
    } else {
      const targetUid = typeof body.targetUid === 'string' ? body.targetUid.trim() : '';
      if (!SAFE_UID.test(targetUid) || targetUid === authInfo.uid) {
        return Response.json({ error: 'Invalid recipient.' }, { status: 400 });
      }
      const [name, devices] = await Promise.all([
        fetchSenderDisplayName(authInfo.uid, authInfo.token),
        fetchTargetPushDocs(targetUid, authInfo.token),
      ]);
      senderName = name;
      targetDevices = devices;

      if (body.kind === 'call') {
        const safeCallId =
          typeof body.callId === 'string' && SAFE_ID.test(body.callId) ? body.callId : 'incoming';
        payloadObj = {
          title: body.video ? 'Incoming video call' : 'Incoming audio call',
          body: `${senderName} is calling you on Conect`,
          tag: `call-${safeCallId}`,
          url: `/?tab=chat&call=${encodeURIComponent(safeCallId)}`,
          kind: 'call',
          callId: safeCallId,
          requireInteraction: true,
          vibrate: [500, 200, 500, 200, 500],
        };
      } else if (body.kind === 'friend_request') {
        payloadObj = {
          title: 'Friend request',
          body: `${senderName} sent you a friend request`,
          tag: `req-${authInfo.uid}`,
          url: '/?tab=chat&mode=Friends',
          kind: 'friend_request',
          requireInteraction: false,
          vibrate: [200, 100, 200],
        };
      } else if (body.kind === 'friend_accepted') {
        payloadObj = {
          title: 'Friend request accepted',
          body: `${senderName} accepted your friend request`,
          tag: `acc-${authInfo.uid}`,
          url: `/?tab=chat&peer=${encodeURIComponent(authInfo.uid)}`,
          kind: 'friend_accepted',
          requireInteraction: false,
          vibrate: [150, 80, 150],
        };
      } else {
        const preview = sanitizeText(typeof body.preview === 'string' ? body.preview : '', 120);
        payloadObj = {
          title: senderName,
          body: preview || 'Sent you a message',
          tag: `msg-${authInfo.uid}`,
          url: `/?tab=chat&peer=${encodeURIComponent(authInfo.uid)}`,
          kind: 'message',
          requireInteraction: false,
          vibrate: [200, 100, 200],
        };
      }
    }

    if (targetDevices.length === 0) {
      return Response.json({ sent: 0, failed: 0, expiredDeviceIds: [] });
    }

    setVapidDetails(config.subject, config.publicKey, config.privateKey);
    const payloadString = JSON.stringify(payloadObj);
    const expiredDeviceIds: string[] = [];
    let sent = 0;
    let failed = 0;

    await Promise.allSettled(
      targetDevices.map(async ({ targetUid, deviceId, sealedSub }) => {
        const sub = unsealSubscription(targetUid, sealedSub, config.privateKey);
        if (!sub) {
          expiredDeviceIds.push(deviceId);
          return;
        }
        try {
          await sendNotification(sub, payloadString, {
            TTL: body.kind === 'call' ? 60 : 86400,
            // High urgency ensures Android Doze delivers notifications promptly even when the app is closed.
            urgency: 'high',
          });
          sent += 1;
        } catch (err) {
          failed += 1;
          const statusCode =
            err && typeof err === 'object' && 'statusCode' in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          console.warn('web-push delivery failed', { statusCode });
          if (statusCode === 404 || statusCode === 410 || statusCode === 403) {
            expiredDeviceIds.push(deviceId);
          }
        }
      })
    );

    return Response.json({ sent, failed, expiredDeviceIds });
  }

  return Response.json({ error: 'Unknown push action.' }, { status: 400 });
}
