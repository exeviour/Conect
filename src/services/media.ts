import { upload } from '@vercel/blob/client';
import { auth } from '../lib/firebase';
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

async function uploadToVercelBlob(uid: string, folder: string, file: File): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in before uploading media.');
  }
  const idToken = await user.getIdToken();
  const safeName = sanitizeFileName(file.name);
  const path = `${folder}/${uid}/${makeDocId('m')}_${safeName}`;

  const blob = await upload(path, file, {
    access: 'public',
    handleUploadUrl: '/api/upload',
    contentType: file.type || undefined,
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    multipart: file.size > 4.5 * 1024 * 1024,
  });

  return blob.url;
}

/**
 * Uploads an image or video to Vercel Blob so every device can load it.
 * For images only, falls back to a compact compressed JPEG data URL when
 * running outside Vercel or before Vercel Blob is connected.
 */
export async function uploadMediaFile(
  uid: string,
  folder: 'posts' | 'avatars' | 'covers' | 'listings',
  file: File
): Promise<MediaEntry> {
  const isVideo = file.type.startsWith('video');
  const maxWidth = folder === 'avatars' ? 320 : folder === 'covers' ? 800 : 720;

  if (isVideo && file.size > 50 * 1024 * 1024) {
    throw new Error('Video is too large. Please choose a video under 50 MB.');
  }

  try {
    const url = await uploadToVercelBlob(uid, folder, file);
    return {
      url,
      type: isVideo ? 'video' : 'image',
      name: clip(file.name || (isVideo ? 'video.mp4' : 'photo.jpg'), LIMITS.mediaName),
    };
  } catch (uploadErr) {
    if (isVideo) {
      const detail = uploadErr instanceof Error ? uploadErr.message : '';
      if (detail.includes('not connected') || detail.includes('503')) {
        throw new Error(
          'Video upload needs Vercel Blob connected in your Vercel project Storage tab (free, no card required).'
        );
      }
      throw new Error(
        detail
          ? `Video upload failed: ${detail}`
          : 'Video upload failed. Please try again with an MP4 or WebM video under 50 MB.'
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
      throw uploadErr;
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
