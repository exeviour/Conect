import type { AppState, PostItem } from '../types';
import { FRESH_STATE } from '../data/constants';

const STORAGE_KEY = 'pamwe';
const DB_NAME = 'pamwe';
const STORE_NAME = 'posts';

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(FRESH_STATE);
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      ...structuredClone(FRESH_STATE),
      ...parsed,
      social: {
        ...FRESH_STATE.social!,
        ...(parsed.social || {}),
      },
      threads: parsed.threads || {},
      calls: parsed.calls || [],
      saved: parsed.saved || [],
      info: parsed.info || {},
      chat:
        Array.isArray(parsed.chat) && parsed.chat.length
          ? parsed.chat.map((m) => ({
              ...m,
              // Clean any legacy mojibake welcome message saved in localStorage
              t: m.t.replace(/[^\x00-\x7F\u00A0-\u024F]/g, '').trim() || 'Welcome to Pamwe!',
            }))
          : structuredClone(FRESH_STATE.chat),
    };
  } catch {
    return structuredClone(FRESH_STATE);
  }
}

export function saveState(state: AppState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function openDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME, { keyPath: 'at' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putPost(post: PostItem): Promise<boolean> {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(post);
      tx.oncomplete = () => resolve(true);
      tx.onabort = () => resolve(false);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function deletePost(at: number): Promise<boolean> {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(at);
      tx.oncomplete = () => resolve(true);
      tx.onabort = () => resolve(false);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getAllPosts(): Promise<PostItem[]> {
  const db = await openDB();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as PostItem[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export function resizeImageToDataUrl(file: File, maxWidth: number, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxWidth / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      URL.revokeObjectURL(url);
      resolve(dataUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image'));
    };
    img.src = url;
  });
}

export function getItemKey(post: PostItem): string {
  return post.sample ? post.title || String(post.at) : String(post.at);
}

export function isVideoBlob(file?: File | Blob | null): boolean {
  return !!file && typeof file.type === 'string' && file.type.startsWith('video');
}

export function isImageBlob(file?: File | Blob | null): boolean {
  return !!file && typeof file.type === 'string' && file.type.startsWith('image');
}

const urlCache = new WeakMap<File | Blob, string>();

export function getBlobUrl(file: File | Blob): string {
  const existing = urlCache.get(file);
  if (existing) return existing;
  const created = URL.createObjectURL(file);
  urlCache.set(file, created);
  return created;
}

export function formatShortDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

export function getPersonInitial(name: string): string {
  const clean = name.replace(/^Sample\s+/, '').trim();
  return (clean[0] || '?').toUpperCase();
}

function extensionFromMime(mime?: string): string {
  if (!mime) return 'bin';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('mp4')) return 'mp4';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('quicktime') || mime.includes('mov')) return 'mov';
  const sub = mime.split('/')[1]?.split(';')[0];
  return sub || 'bin';
}

export function downloadMediaFile(
  file?: File | Blob | null,
  urlFallback?: string,
  baseName = 'conect-media'
): boolean {
  try {
    let href = '';
    let shouldRevoke = false;
    let filename = baseName;

    if (file) {
      href = URL.createObjectURL(file);
      shouldRevoke = true;
      if (file instanceof File && file.name) {
        filename = file.name;
      } else {
        filename = `${baseName}.${extensionFromMime(file.type)}`;
      }
    } else if (urlFallback) {
      href = urlFallback;
      const mimeMatch = urlFallback.match(/^data:([^;]+);/);
      const ext = mimeMatch ? extensionFromMime(mimeMatch[1]) : 'jpg';
      filename = `${baseName}.${ext}`;
    } else {
      return false;
    }

    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();

    if (shouldRevoke) {
      window.setTimeout(() => URL.revokeObjectURL(href), 2000);
    }
    return true;
  } catch {
    return false;
  }
}
