import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const FIREBASE_PROJECT_ID = 'gen-lang-client-0004233798';
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

const ALLOWED_FOLDERS = new Set(['posts', 'avatars', 'covers', 'listings']);
const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/;
const SAFE_UID = /^[a-zA-Z0-9_-]{1,128}$/;

const ALLOWED_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/ogg',
];

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

async function verifyFirebaseBearerToken(request: Request): Promise<string> {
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
  return uid;
}

function assertValidUploadPath(pathname: string, uid: string): void {
  if (!pathname || pathname.includes('..') || pathname.startsWith('/')) {
    throw new Error('INVALID_PATH');
  }
  const parts = pathname.split('/');
  if (parts.length !== 3) {
    throw new Error('INVALID_PATH');
  }
  const [folder, pathUid, fileName] = parts;
  if (!ALLOWED_FOLDERS.has(folder) || pathUid !== uid) {
    throw new Error('INVALID_PATH');
  }
  if (!fileName || fileName.length > 140 || !SAFE_SEGMENT.test(fileName)) {
    throw new Error('INVALID_PATH');
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return Response.json(
      { error: 'Vercel Blob is not connected yet. Connect a Blob store in Vercel Storage.' },
      { status: 503 }
    );
  }

  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return Response.json({ error: 'Invalid upload request.' }, { status: 400 });
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const uid = await verifyFirebaseBearerToken(request);
        assertValidUploadPath(pathname, uid);

        return {
          allowedContentTypes: ALLOWED_CONTENT_TYPES,
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {
        // Upload URL is saved directly to Firestore by the signed-in client.
      },
    });

    return Response.json(jsonResponse);
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'AUTH_REQUIRED' || msg === 'AUTH_INVALID') {
      return Response.json({ error: 'Sign in required to upload media.' }, { status: 401 });
    }
    if (msg === 'INVALID_PATH') {
      return Response.json({ error: 'Invalid upload destination.' }, { status: 400 });
    }
    return Response.json({ error: 'Upload authorization failed.' }, { status: 400 });
  }
}
