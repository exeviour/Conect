import { createRemoteJWKSet, jwtVerify } from 'jose';

const FIREBASE_PROJECT_ID = 'gen-lang-client-0004233798';
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

const SAFE_UID = /^[a-zA-Z0-9_-]{1,128}$/;

interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const DEFAULT_STUN_SERVERS: IceServerConfig[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

// Public Open Relay fallback (ports 80/443 UDP, TCP, and TLS) for mobile 4G networks
const PUBLIC_TURN_FALLBACK: IceServerConfig[] = [
  { urls: 'stun:openrelay.metered.ca:80' },
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turns:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

async function verifyFirebaseBearerToken(request: Request): Promise<void> {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('AUTH_REQUIRED');
  }
  const token = authHeader.slice(7).trim();
  if (!token) throw new Error('AUTH_REQUIRED');

  const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
    issuer: FIREBASE_ISSUER,
    audience: FIREBASE_PROJECT_ID,
    algorithms: ['RS256'],
  });
  const uid = typeof payload.sub === 'string' ? payload.sub : '';
  if (!SAFE_UID.test(uid)) throw new Error('AUTH_INVALID');
}

async function loadDedicatedTurnServers(): Promise<IceServerConfig[] | null> {
  // Option 1: Metered.ca dedicated TURN API (free tier available, no card required)
  const meteredDomain = (process.env.METERED_DOMAIN || '').trim();
  const meteredApiKey = (process.env.METERED_API_KEY || '').trim();
  if (meteredDomain && meteredApiKey && /^[a-zA-Z0-9.-]+$/.test(meteredDomain)) {
    try {
      const apiUrl = `https://${meteredDomain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(meteredApiKey)}`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const list = (await res.json()) as unknown;
        if (Array.isArray(list) && list.length > 0) {
          return list as IceServerConfig[];
        }
      }
    } catch {
      // Fall back below
    }
  }

  // Option 2: Custom TURN server env vars (comma-separated TURN_URLS)
  const turnUrls = (process.env.TURN_URLS || '')
    .split(',')
    .map((u) => u.trim())
    .filter((u) => u.startsWith('turn:') || u.startsWith('turns:') || u.startsWith('stun:'));
  const username = (process.env.TURN_USERNAME || '').trim();
  const credential = (process.env.TURN_CREDENTIAL || '').trim();
  if (turnUrls.length > 0 && username && credential) {
    return [{ urls: turnUrls, username, credential }];
  }

  return null;
}

export async function GET(request: Request): Promise<Response> {
  try {
    await verifyFirebaseBearerToken(request);
  } catch {
    return Response.json({ error: 'Sign in required.' }, { status: 401 });
  }

  const dedicated = await loadDedicatedTurnServers();
  const iceServers: IceServerConfig[] = dedicated
    ? [...DEFAULT_STUN_SERVERS, ...dedicated]
    : [...DEFAULT_STUN_SERVERS, ...PUBLIC_TURN_FALLBACK];

  return Response.json({
    iceServers,
    dedicated: Boolean(dedicated),
  });
}
