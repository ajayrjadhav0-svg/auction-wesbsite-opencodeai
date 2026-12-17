import { Player } from '../types';
import { extractGoogleDriveFileId, normalizePhotoValue } from './photoUtils';

export function safeExportSlug(str: string): string {
  return (
    (str || 'cricket_auction')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'cricket_auction'
  );
}

/**
 * Shared Web Share API Level 2 file-sharing helper with automatic file-download fallback.
 */
export async function shareOrDownloadBlob(
  blob: Blob,
  fileName: string,
  title: string,
  mode: 'download' | 'share'
): Promise<{ outcome: 'shared' | 'downloaded' | 'cancelled'; fileName: string }> {
  if (mode === 'share') {
    try {
      const file = new File([blob], fileName, { type: blob.type || 'application/octet-stream' });
      const nav: any = typeof navigator !== 'undefined' ? navigator : null;
      if (nav && typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          title,
          text: `${title} (${fileName})`,
          files: [file],
        });
        return { outcome: 'shared', fileName };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { outcome: 'cancelled', fileName };
      }
      // Fall through to standard file download when share sheet rejects this MIME type
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return { outcome: 'downloaded', fileName };
}

function rasterizeSourceToSquareJpeg(
  src: string,
  targetSize: number,
  quality: number,
  useCors: boolean
): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (useCors) {
      img.crossOrigin = 'anonymous';
    }
    const timer = setTimeout(() => resolve(null), 10000);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(null);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetSize, targetSize);

        // Center-crop square cover so portraits are never stretched
        const minSide = Math.min(w, h);
        const sx = (w - minSide) / 2;
        const sy = (h - minSide) / 2;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);

        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

async function fetchSameOriginImageAsJpeg(
  url: string,
  targetSize: number,
  quality: number
): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      return await rasterizeSourceToSquareJpeg(objUrl, targetSize, quality, false);
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
}

async function resolveSinglePlayerPhoto(
  playerId: number,
  rawUrl: string,
  targetSize: number,
  quality: number,
  adminToken: string
): Promise<string | null> {
  const src = rawUrl.trim();
  if (!src) return null;

  if (src.startsWith('data:')) {
    return rasterizeSourceToSquareJpeg(src, targetSize, quality, false);
  }

  // Same-origin API endpoint (e.g. /api/players/1/photo?v=...)
  if (src.startsWith('/')) {
    return fetchSameOriginImageAsJpeg(src, targetSize, quality);
  }

  if (/^https?:\/\//i.test(src)) {
    // 1. Prefer same-origin GET /api/players/:id/photo (works without admin token and proxies Google Drive links)
    const viaPlayerEndpoint = await fetchSameOriginImageAsJpeg(
      `/api/players/${playerId}/photo`,
      targetSize,
      quality
    );
    if (viaPlayerEndpoint) return viaPlayerEndpoint;

    // 2. Try CORS-enabled browser fetch (lh3.googleusercontent.com or normalized URL)
    const driveId = extractGoogleDriveFileId(src);
    const normalized = normalizePhotoValue(src).photoUrl || src;
    const corsCandidates = driveId
      ? [`https://lh3.googleusercontent.com/d/${driveId}=w600`, normalized]
      : [normalized];

    for (const candidate of corsCandidates) {
      const direct = await rasterizeSourceToSquareJpeg(candidate, targetSize, quality, true);
      if (direct) return direct;
    }

    // 3. Fallback via POST /api/import/fetch-photo when running with an active admin session
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
      const res = await fetch('/api/import/fetch-photo', {
        method: 'POST',
        headers,
        body: JSON.stringify({ url: src }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.ok && typeof data.dataUri === 'string') {
          return await rasterizeSourceToSquareJpeg(data.dataUri, targetSize, quality, false);
        }
      }
    } catch {
      // Ignore unavailable external photos so export continues cleanly
    }
  }

  return null;
}

/**
 * Resolves all player photos into compact, uniform square JPEG data URIs
 * suitable for embedding in PDF and PowerPoint (.pptx) catalogs.
 */
export async function resolvePlayerPhotosAsJpegMap(
  players: Player[],
  options: { size?: number; quality?: number } = {}
): Promise<Map<number, string>> {
  const targetSize = options.size ?? 220;
  const quality = options.quality ?? 0.8;
  const result = new Map<number, string>();

  const adminToken = (() => {
    try {
      return localStorage.getItem('cricket_auction_admin_token') || '';
    } catch {
      return '';
    }
  })();

  const targets = players.filter((p) => Boolean((p.photoUrl || p.photo || '').trim()));
  const BATCH_SIZE = 6;

  for (let i = 0; i < targets.length; i += BATCH_SIZE) {
    const batch = targets.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (p) => {
        const raw = (p.photoUrl || p.photo || '').trim();
        const jpeg = await resolveSinglePlayerPhoto(p.id, raw, targetSize, quality, adminToken);
        if (jpeg) {
          result.set(p.id, jpeg);
        }
      })
    );
  }

  return result;
}
