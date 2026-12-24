import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
const resolvedFirebaseConfig =
  hostname === 'conect-phi.vercel.app'
    ? { ...firebaseConfig, authDomain: hostname }
    : firebaseConfig;

const app = initializeApp(resolvedFirebaseConfig);

function createDb(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createDb();
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getFriendlyError(error: unknown, fallback = 'Something went wrong.'): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error);
  const combined = `${code} ${msg}`;

  if (combined.includes('unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized yet. Add it in Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (combined.includes('Quota exceeded')) {
    return 'Daily cloud quota reached. It resets at midnight Pacific.';
  }
  if (combined.includes('permission') || combined.includes('PERMISSION_DENIED')) {
    return 'You do not have permission for that action. Try signing in again.';
  }
  if (combined.includes('offline') || combined.includes('network')) {
    return 'You appear to be offline. Check your connection and try again.';
  }
  if (combined.includes('popup-closed-by-user')) {
    return 'Sign-in window was closed before finishing.';
  }
  if (combined.includes('cancelled-popup-request')) {
    return 'Sign-in was interrupted. Please tap Continue with Google again.';
  }
  if (combined.includes('popup-blocked')) {
    return 'Pop-up was blocked by your browser. Please allow pop-ups and try again.';
  }
  if (combined.includes('operation-not-allowed')) {
    return 'Google sign-in is not enabled in Firebase Authentication.';
  }
  if (combined.includes('web-storage-unsupported')) {
    return 'Please enable browser cookies/storage to sign in.';
  }
  if (combined.includes('internal-error')) {
    const customMsg =
      error &&
      typeof error === 'object' &&
      'customData' in error &&
      (error as { customData?: { message?: unknown } }).customData?.message
        ? String((error as { customData?: { message?: unknown } }).customData?.message)
        : '';
    const extra = customMsg ? ` — ${customMsg}` : '';
    return `${fallback} (${code || 'auth/internal-error'}${extra}). Try "Sign in with redirect" below, or check API key & OAuth origins in Google Cloud Console.`;
  }
  return code ? `${fallback} (${code})` : fallback;
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  window.setTimeout(() => void testConnection(), 2500);
} else {
  void testConnection();
}
