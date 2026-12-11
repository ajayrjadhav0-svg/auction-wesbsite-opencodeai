/**
 * Extracts a Google Drive file ID from common Google Forms / Google Drive URL formats.
 */
export function extractGoogleDriveFileId(url: string): string | null {
  const s = (url || '').trim();
  if (!/(drive\.google\.com|docs\.google\.com|drive\.usercontent\.google\.com|lh3\.googleusercontent\.com)/i.test(s)) {
    return null;
  }

  const patterns = [
    /[?&]id=([a-zA-Z0-9_-]{10,})/i,
    /\/file\/d\/([a-zA-Z0-9_-]{10,})/i,
    /\/d\/([a-zA-Z0-9_-]{10,})/i,
  ];
  for (const re of patterns) {
    const match = s.match(re);
    if (match && match[1]) return match[1];
  }
  return null;
}

/**
 * Normalizes a CSV photo cell value (including Google Forms multi-file cells and
 * Google Drive links) into a usable image URL or filename hint.
 */
export function normalizePhotoValue(raw?: string): { photoUrl?: string; photoHint?: string } {
  const s = (raw || '').trim();
  if (!s) return {};
  if (s.startsWith('data:')) return { photoUrl: s };

  // Google Forms file upload questions can separate multiple URLs with commas/newlines
  const firstCandidate = s.split(/[\r\n,]+/).map((part) => part.trim()).find(Boolean) || s;

  if (/^https?:\/\//i.test(firstCandidate)) {
    const driveId = extractGoogleDriveFileId(firstCandidate);
    if (driveId) {
      // Google Drive thumbnail endpoint works cleanly in <img> tags with referrerPolicy="no-referrer"
      return { photoUrl: `https://drive.google.com/thumbnail?id=${driveId}&sz=w600` };
    }
    return { photoUrl: firstCandidate };
  }

  // Bare filename -> hint only (don't render as broken URL)
  return { photoHint: firstCandidate };
}

export function normalizeNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[\u2000-\u206F\uFEFF\u3000]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractNameFromFilename(fn: string): string {
  const base = fn.replace(/\.[^.]+$/, '');
  const afterDash = base.match(/\s*-\s*(.+)$/);
  if (afterDash && afterDash[1]) return normalizeNameKey(afterDash[1]);
  return normalizeNameKey(base);
}
