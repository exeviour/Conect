import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../lib/firebase';
import type { MediaEntry } from '../types';
import { LIMITS, clip, makeDocId } from './validation';

function sanitizeFileName(name: string): string {
  return clip((name || 'media').replace(/[^a-zA-Z0-9._-]/g, '_'), 80) || 'media';
}

export function compressImageToDataUrl(
  file: File,
  maxWidth = 720,
  quality = 0.68
): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxWidth / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      let q = quality;
      let dataUrl = canvas.toDataURL('image/jpeg', q);
      // Keep well below LIMITS.mediaUrl (350k chars) for Firestore fallback
      while (dataUrl.length > 260000 && q > 0.35) {
        q -= 0.1;
        dataUrl = canvas.toDataURL('image/jpeg', q);
      }
      URL.revokeObjectURL(url);
      if (dataUrl.length > LIMITS.mediaUrl) {
        reject(new Error('Image is still too large after compressing.'));
        return;
      }
      resolve(dataUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image.'));
    };
    img.src = url;
  });
}

async function uploadToStorage(uid: string, folder: string, file: File): Promise<string> {
  const safeName = sanitizeFileName(file.name);
  const path = `${folder}/${uid}/${makeDocId('m')}_${safeName}`;
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, file, {
    contentType: file.type || undefined,
  });
  return getDownloadURL(storageRef);
}

/**
 * Uploads an image or video to Firebase Storage so every device can load it.
 * For images only, falls back to a compact compressed JPEG data URL if Storage
 * is not enabled or rejects the write yet.
 */
export async function uploadMediaFile(
  uid: string,
  folder: 'posts' | 'avatars' | 'covers' | 'listings',
  file: File
): Promise<MediaEntry> {
  const isVideo = file.type.startsWith('video');
  const maxWidth = folder === 'avatars' ? 320 : folder === 'covers' ? 800 : 720;

  try {
    const url = await uploadToStorage(uid, folder, file);
    return {
      url,
      type: isVideo ? 'video' : 'image',
      name: clip(file.name || (isVideo ? 'video.mp4' : 'photo.jpg'), LIMITS.mediaName),
    };
  } catch (storageErr) {
    if (isVideo) {
      throw new Error(
        'Video upload requires Firebase Storage rules to be enabled in the Firebase console.'
      );
    }
    try {
      const compactUrl = await compressImageToDataUrl(file, maxWidth, 0.68);
      return {
        url: compactUrl,
        type: 'image',
        name: clip(file.name || 'photo.jpg', LIMITS.mediaName),
      };
    } catch {
      throw storageErr;
    }
  }
}

export async function downloadRemoteMedia(url: string, baseName = 'conect-media'): Promise<boolean> {
  try {
    let href = url;
    let shouldRevoke = false;
    let ext = 'jpg';

    if (url.startsWith('data:')) {
      const m = url.match(/^data:([^;]+);/);
      if (m?.[1].includes('png')) ext = 'png';
      else if (m?.[1].includes('webp')) ext = 'webp';
      else if (m?.[1].includes('mp4')) ext = 'mp4';
      else if (m?.[1].includes('webm')) ext = 'webm';
    } else {
      try {
        const res = await fetch(url);
        if (res.ok) {
          const blob = await res.blob();
          href = URL.createObjectURL(blob);
          shouldRevoke = true;
          if (blob.type.includes('mp4')) ext = 'mp4';
          else if (blob.type.includes('webm')) ext = 'webm';
          else if (blob.type.includes('png')) ext = 'png';
          else if (blob.type.includes('webp')) ext = 'webp';
          else if (blob.type.includes('quicktime')) ext = 'mov';
        }
      } catch {
        // Fallback to direct anchor download if CORS blocks fetch
        if (/\.mp4(\?|$)/i.test(url)) ext = 'mp4';
        else if (/\.webm(\?|$)/i.test(url)) ext = 'webm';
        else if (/\.png(\?|$)/i.test(url)) ext = 'png';
      }
    }

    const a = document.createElement('a');
    a.href = href;
    a.download = `${baseName}.${ext}`;
    a.rel = 'noopener';
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    a.remove();

    if (shouldRevoke) {
      window.setTimeout(() => URL.revokeObjectURL(href), 2500);
    }
    return true;
  } catch {
    return false;
  }
}
