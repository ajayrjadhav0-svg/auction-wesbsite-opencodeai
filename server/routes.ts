import express, { Request, Response } from 'express';
import crypto from 'crypto';
import zlib from 'zlib';
import { db } from './db';
import { generateStandaloneAuctionHTML } from './htmlGenerator';
import {
  getAuthStatus,
  startAdminLogin,
  verifyAdminOtp,
  endAdminSession,
  isValidAdminSession,
} from './auth';
import {
  getTotpStatus,
  startTotpEnrollment,
  confirmTotpEnrollment,
  disableTotp,
} from './totp';
import { appendAudit, getAuditLog } from './audit';

export const apiRouter = express.Router();

/** Admin session token from the login flow (body token or Authorization header). */
function adminSessionToken(req: Request): string {
  const bodyToken = String((req.body && req.body.token) || '');
  if (bodyToken) return bodyToken;
  const header = String(req.headers.authorization || '');
  return header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
}

function requireAdminSession(req: Request, res: Response): string | null {
  const token = adminSessionToken(req);
  if (!isValidAdminSession(token)) {
    res.status(401).json({ ok: false, message: 'Admin session expired. Please sign in again.' });
    return null;
  }
  return token;
}

/* ------------------------------------------------------------------ *
 *  Payload slimming                                                    *
 *  Viewers re-fetch state every 2.5s, so inline base64 images          *
 *  (tournament logo, player photos) are rewritten to small API URLs    *
 *  and served from dedicated cacheable endpoints instead.              *
 * ------------------------------------------------------------------ */

const DATA_IMAGE_PREFIX = 'data:image/';
const imageStringHashCache = new Map<string, { source: string; tag: string }>();

function getImageVersionTag(cacheKey: string, dataUri: string): string {
  const cached = imageStringHashCache.get(cacheKey);
  if (cached && cached.source === dataUri) return cached.tag;
  const tag = crypto.createHash('sha1').update(dataUri).digest('hex').slice(0, 8);
  if (imageStringHashCache.size > 600) imageStringHashCache.clear();
  imageStringHashCache.set(cacheKey, { source: dataUri, tag });
  return tag;
}

function slimImages(value: any): any {
  if (Array.isArray(value)) {
    return value.map(slimImages);
  }
  if (value && typeof value === 'object') {
    const out: any = {};
    for (const [key, val] of Object.entries(value)) {
      if (typeof val === 'string' && val.startsWith(DATA_IMAGE_PREFIX)) {
        if ((key === 'photo' || key === 'photoUrl') && typeof value.id === 'number') {
          const v = getImageVersionTag(`player:${value.id}:${key}`, val);
          out[key] = `/api/players/${value.id}/photo?v=${v}`;
        } else if (key === 'logo' && typeof value.id === 'string') {
          const v = getImageVersionTag(`team:${value.id}:logo`, val);
          out[key] = `/api/teams/${encodeURIComponent(value.id)}/logo?v=${v}`;
        } else if (key === 'tournamentLogo') {
          const v = getImageVersionTag('tournament:logo', val);
          out[key] = `/api/tournament/logo?v=${v}`;
        } else {
          out[key] = val; // unknown carrier — keep as-is rather than break it
        }
      } else {
        out[key] = slimImages(val);
      }
    }
    return out;
  }
  return value;
}

// Apply to every JSON response from the API (state polls + mutation results)
apiRouter.use((req: Request, res: Response, next) => {
  const originalJson = res.json.bind(res);
  res.json = (body: any) => originalJson(slimImages(body));
  next();
});

/**
 * Reverse of slimImages for incoming mutations: admin screens that edit a
 * player or the league send back the API URL we gave them — restore the
 * stored data-URI so a save never replaces an image with its own URL.
 */
function unslimImages(value: any): void {
  if (Array.isArray(value)) {
    value.forEach(unslimImages);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, val] of Object.entries(value)) {
      if (typeof val === 'string') {
        if (/^\/api\/tournament\/logo(?:\?.*)?$/.test(val)) {
          const logo = db.getState()?.settings?.tournamentLogo;
          if (typeof logo === 'string') {
            value[key] = logo;
          } else {
            // No stored logo — clear the slimmed placeholder so the client
            // doesn't keep a broken /api/tournament/logo reference.
            delete value[key];
          }
        } else {
          const match = val.match(/^\/api\/players\/(\d+)\/photo(?:\?.*)?$/);
          if (match) {
            const player = db.getState().players.find((p: any) => String(p.id) === match[1]);
            const stored = player
              ? [player.photo, player.photoUrl].find(
                  (v: any) => typeof v === 'string' && v.startsWith(DATA_IMAGE_PREFIX)
                )
              : undefined;
            if (stored) value[key] = stored;
          } else {
            const teamMatch = val.match(/^\/api\/teams\/([^/?]+)\/logo(?:\?.*)?$/);
            if (teamMatch) {
              const targetId = decodeURIComponent(teamMatch[1]);
              const team = db.getState().teams.find((t: any) => t.id === targetId);
              if (team && typeof team.logo === 'string' && team.logo.startsWith(DATA_IMAGE_PREFIX)) {
                value[key] = team.logo;
              }
            }
          }
        }
      } else if (val && typeof val === 'object') {
        unslimImages(val);
      }
    }
  }
}

apiRouter.use((req: Request, res: Response, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.body && typeof req.body === 'object') {
    unslimImages(req.body);
  }
  next();
});

// Only admins may mutate auction state. Viewers are read-only,
// except public player self-registration.
const PUBLIC_MUTATION_PATHS = new Set([
  '/auth/login',
  '/auth/verify',
  '/auth/logout',
]);
function isPublicMutation(req: Request): boolean {
  if (PUBLIC_MUTATION_PATHS.has(req.path)) return true;
  // Public self-registration form: allow creating a player only.
  if (req.method === 'POST' && req.path === '/players') return true;
  return false;
}
apiRouter.use((req: Request, res: Response, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }
  if (isPublicMutation(req)) {
    return next();
  }
  if (!isValidAdminSession(adminSessionToken(req))) {
    return res.status(403).json({
      ok: false,
      error: 'Admin access required. Viewers can only view the auction.',
      message: 'Admin access required. Viewers can only view the auction.',
    });
  }
  next();
});

interface DecodedImageEntry {
  source: string;
  etag: string;
  mime: string;
  buf: Buffer;
}

const decodedImageCache = new Map<string, DecodedImageEntry>();

function getDecodedImage(cacheKey: string, dataUri: string): DecodedImageEntry | null {
  const existing = decodedImageCache.get(cacheKey);
  if (existing && existing.source === dataUri) {
    return existing;
  }
  const match = dataUri.match(/^data:(image\/[a-z+]+);base64,([\s\S]+)$/i);
  if (!match) return null;

  const etag = `"img-${crypto.createHash('sha1').update(match[2]).digest('hex').slice(0, 16)}"`;
  const entry: DecodedImageEntry = {
    source: dataUri,
    etag,
    mime: match[1],
    buf: Buffer.from(match[2], 'base64'),
  };
  // Keep cache bounded in case players are repeatedly wiped/re-created
  if (decodedImageCache.size > 500) {
    decodedImageCache.clear();
  }
  decodedImageCache.set(cacheKey, entry);
  return entry;
}

/** Decode a stored data-URI image back into bytes for an <img> endpoint with ETag caching. */
function sendDataUriImage(req: Request, res: Response, cacheKey: string, dataUri: string): void {
  const entry = getDecodedImage(cacheKey, dataUri);
  if (!entry) {
    res.status(404).json({ error: 'No image available' });
    return;
  }
  res.set('ETag', entry.etag);
  // Content-hashed ?v= URLs can be cached immutably for 24h (eliminates repeat 304 polls per avatar);
  // unversioned URLs revalidate immediately.
  if (req.query && typeof req.query.v === 'string' && req.query.v.length > 0) {
    res.set('Cache-Control', 'public, max-age=86400, immutable');
  } else {
    res.set('Cache-Control', 'public, max-age=0, must-revalidate');
  }
  const ifNoneMatch = String(req.headers['if-none-match'] || '');
  if (ifNoneMatch && ifNoneMatch.includes(entry.etag)) {
    res.status(304).end();
    return;
  }
  res.type(entry.mime);
  res.send(entry.buf);
}

function isSafeExternalPhotoUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getDriveIdFromUrl(url: string): string | null {
  if (!/(drive\.google\.com|docs\.google\.com|drive\.usercontent\.google\.com|lh3\.googleusercontent\.com)/i.test(url)) {
    return null;
  }
  const patterns = [
    /[?&]id=([a-zA-Z0-9_-]{10,})/i,
    /\/file\/d\/([a-zA-Z0-9_-]{10,})/i,
    /\/d\/([a-zA-Z0-9_-]{10,})/i,
  ];
  for (const re of patterns) {
    const m = url.match(re);
    if (m && m[1]) return m[1];
  }
  return null;
}

function sniffImageMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  // GIF: GIF87a / GIF89a
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif';
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

async function fetchExternalPhotoData(
  rawUrl: string
): Promise<
  | { ok: true; mime: string; buf: Buffer; dataUri: string }
  | { ok: false; status: number; privateDrive: boolean; message: string }
> {
  const parsed = isSafeExternalPhotoUrl(rawUrl);
  if (!parsed) {
    return { ok: false, status: 400, privateDrive: false, message: 'Invalid or unsupported photo URL.' };
  }

  const driveId = getDriveIdFromUrl(rawUrl);
  const candidates = driveId
    ? [
        `https://lh3.googleusercontent.com/d/${driveId}=w1000`,
        `https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`,
        `https://drive.google.com/thumbnail?id=${driveId}&sz=w600`,
        `https://drive.google.com/uc?export=view&id=${driveId}`,
        `https://drive.usercontent.google.com/download?id=${driveId}&export=download&confirm=t`,
        `https://drive.usercontent.google.com/download?id=${driveId}&export=view`,
        `https://drive.google.com/uc?export=download&confirm=t&id=${driveId}`,
        `https://lh3.googleusercontent.com/d/${driveId}=w600`,
      ]
    : [parsed.toString()];

  let sawPrivateDriveHtml = false;
  for (const candidateUrl of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const upstream = await fetch(candidateUrl, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
      });
      clearTimeout(timer);

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      const isDirectImageType =
        contentType.startsWith('image/') &&
        !contentType.includes('heic') &&
        !contentType.includes('heif');
      const isOctetStream =
        contentType.includes('octet-stream') || contentType === '';

      if (upstream.ok && (isDirectImageType || isOctetStream)) {
        const buf = Buffer.from(await upstream.arrayBuffer());
        if (buf.byteLength > 0 && buf.byteLength <= 10 * 1024 * 1024) {
          const sniffed = sniffImageMime(buf);
          const mime = isDirectImageType ? contentType.split(';')[0].trim() : sniffed;
          if (mime) {
            const dataUri = `data:${mime};base64,${buf.toString('base64')}`;
            return { ok: true, mime, buf, dataUri };
          }
        }
      } else if (driveId && contentType.includes('text/html')) {
        const finalUrl = String(upstream.url || '').toLowerCase();
        if (finalUrl.includes('accounts.google.com') || upstream.status === 401 || upstream.status === 403) {
          sawPrivateDriveHtml = true;
        } else {
          const htmlSample = (await upstream.text().catch(() => '')).slice(0, 4000);
          if (/ServiceLogin|accounts\.google\.com|Request access|You need access/i.test(htmlSample)) {
            sawPrivateDriveHtml = true;
          }
        }
      }
    } catch {
      // Try next candidate URL
    }
  }

  if (sawPrivateDriveHtml) {
    return {
      ok: false,
      status: 422,
      privateDrive: true,
      message: 'Google Drive file is private — set sharing to "Anyone with the link".',
    };
  }

  return {
    ok: false,
    status: 422,
    privateDrive: false,
    message: 'Could not download an image from this link.',
  };
}

// GET a player's stored photo (kept out of /api/state to keep polling tiny; also proxies external/Drive links)
apiRouter.get('/players/:id/photo', async (req: Request, res: Response) => {
  const player = db.getState().players.find((p: any) => String(p.id) === String(req.params.id));
  const candidates = player
    ? [player.photo, player.photoUrl].filter((v: any) => typeof v === 'string' && v.trim().length > 0)
    : [];

  for (const candidate of candidates) {
    const src = (candidate as string).trim();
    if (src.startsWith(DATA_IMAGE_PREFIX)) {
      return sendDataUriImage(req, res, `player:${player.id}`, src);
    }
    if (/^https?:\/\//i.test(src)) {
      const cacheKey = `player-ext:${player.id}`;
      const cached = decodedImageCache.get(cacheKey);
      if (cached && cached.source === src) {
        res.set('ETag', cached.etag);
        res.set('Cache-Control', 'public, max-age=3600');
        if (String(req.headers['if-none-match'] || '').includes(cached.etag)) {
          return res.status(304).end();
        }
        res.type(cached.mime);
        return res.send(cached.buf);
      }

      const fetched = await fetchExternalPhotoData(src);
      if (fetched.ok) {
        const etag = `"img-${crypto.createHash('sha1').update(fetched.buf).digest('hex').slice(0, 16)}"`;
        if (decodedImageCache.size > 500) decodedImageCache.clear();
        decodedImageCache.set(cacheKey, {
          source: src,
          etag,
          mime: fetched.mime,
          buf: fetched.buf,
        });
        res.set('ETag', etag);
        res.set('Cache-Control', 'public, max-age=3600');
        res.type(fetched.mime);
        return res.send(fetched.buf);
      }
    }
  }
  res.status(404).json({ error: 'No stored image for this player' });
});

// GET the tournament logo (served once, then cached with ETag)
apiRouter.get('/tournament/logo', (req: Request, res: Response) => {
  const logo = db.getState()?.settings?.tournamentLogo;
  if (typeof logo === 'string' && logo.startsWith(DATA_IMAGE_PREFIX)) {
    return sendDataUriImage(req, res, 'tournament:logo', logo);
  }
  res.status(404).json({ error: 'No stored logo' });
});

// GET a team's stored logo (kept out of /api/state to keep polling tiny)
apiRouter.get('/teams/:id/logo', (req: Request, res: Response) => {
  const targetId = decodeURIComponent(String(req.params.id || ''));
  const team = db.getState().teams.find((t: any) => t.id === targetId);
  if (team && typeof team.logo === 'string' && team.logo.startsWith(DATA_IMAGE_PREFIX)) {
    return sendDataUriImage(req, res, `team:${team.id}`, team.logo);
  }
  res.status(404).json({ error: 'No stored logo for this team' });
});

interface CachedStatePayload {
  version: number;
  rosterVersion: number;
  etag: string;
  jsonBuffer: Buffer;
  gzipBuffer: Buffer;
  deltaBuffer: Buffer;
}

let cachedStatePayload: CachedStatePayload | null = null;

function getSerializedStatePayload(): CachedStatePayload {
  const version = db.getStateVersion();
  const rosterVersion = db.getRosterVersion();
  const rosterTag = db.getRosterTag();
  if (cachedStatePayload && cachedStatePayload.version === version) {
    return cachedStatePayload;
  }
  const fullState = db.getState();
  const slimmed = slimImages(fullState);
  const jsonBuffer = Buffer.from(JSON.stringify(slimmed), 'utf-8');
  const gzipBuffer = zlib.gzipSync(jsonBuffer, { level: 6 });
  const deltaBuffer = Buffer.from(
    JSON.stringify({
      delta: true,
      stateVersion: version,
      rosterVersion: rosterTag,
      bidding: fullState.bidding,
    }),
    'utf-8'
  );
  cachedStatePayload = {
    version,
    rosterVersion,
    etag: db.getStateEtag(),
    jsonBuffer,
    gzipBuffer,
    deltaBuffer,
  };
  return cachedStatePayload;
}

// GET synchronized auction state (returns 304 Not Modified when unchanged;
// returns ~250-byte delta JSON when only bidding changed since client's knownRoster;
// otherwise serves pre-slimmed + pre-gzipped full state cached once per stateVersion)
apiRouter.get('/state', (req: Request, res: Response) => {
  try {
    const etag = db.getStateEtag();
    const rosterTag = db.getRosterTag();
    res.set('ETag', etag);
    res.set('X-Roster-Version', rosterTag);
    res.set('Cache-Control', 'no-cache');
    res.set('Vary', 'Accept-Encoding');

    const ifNoneMatch = String(req.headers['if-none-match'] || '');
    if (ifNoneMatch && ifNoneMatch.includes(etag)) {
      return res.status(304).end();
    }

    const payload = getSerializedStatePayload();
    const knownRoster = typeof req.query?.knownRoster === 'string' ? req.query.knownRoster : '';
    if (knownRoster && knownRoster === rosterTag) {
      res.set('Content-Type', 'application/json; charset=utf-8');
      res.set('Content-Length', String(payload.deltaBuffer.length));
      return res.status(200).end(payload.deltaBuffer);
    }

    const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
    res.set('Content-Type', 'application/json; charset=utf-8');
    if (acceptEncoding.includes('gzip')) {
      res.set('Content-Encoding', 'gzip');
      res.set('Content-Length', String(payload.gzipBuffer.length));
      return res.status(200).end(payload.gzipBuffer);
    }
    res.set('Content-Length', String(payload.jsonBuffer.length));
    return res.status(200).end(payload.jsonBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET admin audit log (admin only)
apiRouter.get('/audit-log', (req: Request, res: Response) => {
  if (!isValidAdminSession(adminSessionToken(req))) {
    return res.status(403).json({ ok: false, message: 'Admin access required.' });
  }
  const limit = Number(req.query.limit || 200);
  res.json({ ok: true, entries: getAuditLog(limit) });
});

/* ------------------------------------------------------------------ *
 *  Admin two-step verification (password + emailed one-time code)
 * ------------------------------------------------------------------ */

// GET whether admin email / mail transport is configured
apiRouter.get('/auth/status', (req: Request, res: Response) => {
  res.json(getAuthStatus());
});

// POST step 1: verify admin password and email a 6-digit code
apiRouter.post('/auth/login', async (req: Request, res: Response) => {
  try {
    const { password, bypassCode } = req.body || {};
    const tournamentName = db.getState()?.settings?.tournamentName;
    const result = await startAdminLogin(String(password || ''), tournamentName, bypassCode);
    if (!result.ok) {
      return res.status(401).json(result);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message || 'Failed to start admin login' });
  }
});

// POST step 2: verify the emailed code and issue an admin session token
apiRouter.post('/auth/verify', (req: Request, res: Response) => {
  try {
    const { challengeId, code } = req.body || {};
    if (!challengeId || !code) {
      return res.status(400).json({ ok: false, message: 'challengeId and code are required' });
    }
    const result = verifyAdminOtp(String(challengeId), String(code));
    if (!result.ok) {
      return res.status(401).json(result);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message || 'Failed to verify code' });
  }
});

// GET validate an existing admin session token
apiRouter.get('/auth/session', (req: Request, res: Response) => {
  const token = String((req.query.token as string) || '');
  res.json({ valid: isValidAdminSession(token) });
});

// POST end an admin session
apiRouter.post('/auth/logout', (req: Request, res: Response) => {
  endAdminSession(String((req.body && req.body.token) || ''));
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ *
 *  Authenticator-app (TOTP) two-step verification
 * ------------------------------------------------------------------ */

// GET whether an authenticator app is enrolled (no secrets exposed)
apiRouter.get('/auth/totp/status', (req: Request, res: Response) => {
  res.json(getTotpStatus());
});

// POST step 1 of enrollment: mint a secret + QR for the signed-in admin
apiRouter.post('/auth/totp/setup', async (req: Request, res: Response) => {
  try {
    const token = requireAdminSession(req, res);
    if (!token) return;
    const issuer = db.getState()?.settings?.tournamentName || 'Cricket Auction';
    const result = await startTotpEnrollment(token, issuer, 'admin');
    if (!result.ok) {
      return res.status(400).json(result);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message || 'Failed to start authenticator setup' });
  }
});

// POST step 2 of enrollment: confirm a live code, receive backup codes once
apiRouter.post('/auth/totp/confirm', (req: Request, res: Response) => {
  try {
    const token = requireAdminSession(req, res);
    if (!token) return;
    const { code } = req.body || {};
    if (!code) {
      return res.status(400).json({ ok: false, message: 'A 6-digit code from your app is required.' });
    }
    const result = confirmTotpEnrollment(token, String(code));
    if (!result.ok) {
      return res.status(400).json(result);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message || 'Failed to confirm authenticator setup' });
  }
});

// POST disable authenticator verification (requires a valid current/backup code)
apiRouter.post('/auth/totp/disable', (req: Request, res: Response) => {
  try {
    const token = requireAdminSession(req, res);
    if (!token) return;
    const result = disableTotp(String((req.body && req.body.code) || ''));
    if (!result.ok) {
      return res.status(400).json(result);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message || 'Failed to disable authenticator app' });
  }
});

// GET teams
apiRouter.get('/teams', (req: Request, res: Response) => {
  res.json(db.getState().teams);
});

// GET team squad
apiRouter.get('/teams/:id/squad', (req: Request, res: Response) => {
  const squad = db.getTeamSquad(req.params.id);
  res.json(squad);
});

// POST assign an Icon player to a team squad (Admin)
apiRouter.post('/teams/:id/icons', (req: Request, res: Response) => {
  const { playerId, iconPrice } = req.body || {};
  if (!playerId) {
    return res.status(400).json({ error: 'playerId is required' });
  }
  const result = db.assignTeamIcon(
    req.params.id,
    Number(playerId),
    iconPrice !== undefined ? Number(iconPrice) : undefined
  );
  if (result.success) {
    appendAudit('team.assign_icon', { teamId: String(req.params.id), playerId: Number(playerId), iconPrice });
    return res.json(result);
  }
  return res.status(400).json({ error: result.message });
});

// DELETE remove an Icon player from a team squad back to Available pool (Admin)
apiRouter.delete('/teams/:id/icons/:playerId', (req: Request, res: Response) => {
  const playerId = Number(req.params.playerId);
  const result = db.removeTeamIcon(playerId);
  if (result.success) {
    appendAudit('team.remove_icon', { teamId: String(req.params.id), playerId });
    return res.json(result);
  }
  return res.status(400).json({ error: result.message });
});

// POST add a new team (Admin)
apiRouter.post('/teams', (req: Request, res: Response) => {
  const result = db.addTeam(req.body);
  if (result.success) appendAudit('team.add', { name: req.body?.name, id: (result as any)?.team?.id });
  if (!result.success) {
    return res.status(400).json({ error: result.message });
  }
  res.json({ ...result, state: db.getState() });
});

// PUT update team (Admin)
apiRouter.put('/teams/:id', (req: Request, res: Response) => {
  const result = db.updateTeam(req.params.id, req.body);
  if (result.success) appendAudit('team.update', { id: String(req.params.id), name: req.body?.name });
  if (!result.success) {
    return res.status(400).json({ error: result.message });
  }
  res.json({ ...result, state: db.getState() });
});

// DELETE team (Admin)
apiRouter.delete('/teams/:id', (req: Request, res: Response) => {
  const result = db.deleteTeam(req.params.id);
  if (result.success) appendAudit('team.delete', { id: String(req.params.id) });
  if (!result.success) {
    return res.status(400).json({ error: result.message });
  }
  res.json({ ...result, state: db.getState() });
});

// POST update tournament settings (Admin)
apiRouter.post('/settings', (req: Request, res: Response) => {
  try {
    const updatedState = db.updateSettings(req.body);
    appendAudit('settings.update', { keys: Object.keys(req.body || {}) });
    res.json({ message: 'Settings updated successfully', state: updatedState });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET players with search/filtering
apiRouter.get('/players', (req: Request, res: Response) => {
  const { search, role, status } = req.query;
  let players = db.getState().players;

  if (search && typeof search === 'string') {
    const q = search.toLowerCase();
    players = players.filter(
      p =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
    );
  }

  if (role && typeof role === 'string' && role !== 'ALL') {
    players = players.filter(p => p.role.toLowerCase() === role.toLowerCase());
  }

  if (status && typeof status === 'string' && status !== 'ALL') {
    players = players.filter(p => p.status.toLowerCase() === status.toLowerCase());
  }

  res.json(players);
});

// POST update live bid
apiRouter.post('/auction/bid', (req: Request, res: Response) => {
  const { playerId, teamId, amount } = req.body;
  if (!playerId || typeof amount !== 'number') {
    return res.status(400).json({ error: 'playerId and amount are required' });
  }

  const updatedState = db.updateBidding(Number(playerId), teamId || null, amount);
  appendAudit('auction.bid', { playerId: Number(playerId), teamId: teamId || null, amount });
  res.json(updatedState);
});

// POST validate sale before confirming
apiRouter.post('/auction/validate', (req: Request, res: Response) => {
  const { playerId, teamId, price } = req.body;
  if (!playerId || !teamId || typeof price !== 'number') {
    return res.status(400).json({ error: 'playerId, teamId, and price are required' });
  }

  const validation = db.validateSale(Number(playerId), teamId, price);
  res.json(validation);
});

// POST sell player
apiRouter.post('/auction/sell', (req: Request, res: Response) => {
  const { playerId, teamId, price, adminOverride } = req.body;
  if (!playerId || !teamId || typeof price !== 'number') {
    return res.status(400).json({ error: 'playerId, teamId, and price are required' });
  }

  const result = db.sellPlayer(Number(playerId), teamId, price, Boolean(adminOverride));
  if (result.success) appendAudit('auction.sell', { playerId: Number(playerId), teamId, price, adminOverride: Boolean(adminOverride) });
  if (!result.success) {
    return res.status(400).json({ error: result.message });
  }

  res.json({ message: result.message, state: result.state });
});

// POST mark unsold
apiRouter.post('/auction/unsold', (req: Request, res: Response) => {
  const { playerId } = req.body;
  if (!playerId) {
    return res.status(400).json({ error: 'playerId is required' });
  }

  const result = db.markUnsold(Number(playerId));
  appendAudit('auction.unsold', { playerId: Number(playerId) });
  res.json(result);
});

// POST reopen sold or unsold player
apiRouter.post('/auction/reopen', (req: Request, res: Response) => {
  const { playerId } = req.body;
  if (!playerId) {
    return res.status(400).json({ error: 'playerId is required' });
  }

  const result = db.reopenPlayer(Number(playerId));
  if (result.success) appendAudit('auction.reopen', { playerId: Number(playerId) });
  if (!result.success) {
    return res.status(400).json({ error: result.message });
  }

  res.json(result);
});

// POST navigate auction player (next / prev / jump)
apiRouter.post('/auction/navigate', (req: Request, res: Response) => {
  const { direction, playerId } = req.body;

  if (direction === 'next') {
    appendAudit('auction.navigate', { direction: 'next' });
    return res.json(db.nextPlayer());
  }
  if (direction === 'prev') {
    appendAudit('auction.navigate', { direction: 'prev' });
    return res.json(db.prevPlayer());
  }
  if (playerId) {
    appendAudit('auction.navigate', { playerId: Number(playerId) });
    return res.json(db.setCurrentPlayer(Number(playerId)));
  }

  res.status(400).json({ error: 'Invalid navigation parameters' });
});

// POST select specific player for auction (Admin feature)
apiRouter.post('/auction/select-player', (req: Request, res: Response) => {
  const { playerId } = req.body;
  if (!playerId) {
    return res.status(400).json({ error: 'playerId is required' });
  }
  const state = db.setCurrentPlayer(Number(playerId));
  appendAudit('auction.select_player', { playerId: Number(playerId) });
  res.json({ message: `Player #${playerId} selected for auction`, state });
});

// CRUD for Players
apiRouter.post('/players', (req: Request, res: Response) => {
  const result = db.addPlayer(req.body);
  appendAudit('player.add', { name: req.body?.name, id: (result as any)?.player?.id });
  res.json({ ...result, state: db.getState() });
});

apiRouter.put('/players/:id', (req: Request, res: Response) => {
  const result = db.updatePlayer(Number(req.params.id), req.body);
  if (result.success) appendAudit('player.update', { id: Number(req.params.id), name: req.body?.name });
  if (!result.success) {
    return res.status(400).json({ error: result.message });
  }
  res.json({ ...result, state: db.getState() });
});

apiRouter.delete('/players/:id', (req: Request, res: Response) => {
  const result = db.deletePlayer(Number(req.params.id));
  if (result.success) appendAudit('player.delete', { id: Number(req.params.id) });
  if (!result.success) {
    return res.status(400).json({ error: result.message });
  }
  res.json(result);
});

// Erase / Clear all players (Admin)
apiRouter.post('/players/clear', (req: Request, res: Response) => {
  const result = db.clearAllPlayers();
  appendAudit('players.clear', {});
  res.json(result);
});

apiRouter.delete('/players', (req: Request, res: Response) => {
  const result = db.clearAllPlayers();
  res.json(result);
});

// Reset auction state (official, pre-auction, clear, or clear-players)
apiRouter.post('/reset', (req: Request, res: Response) => {
  const { mode } = req.body;
  if (mode === 'clear-players') {
    const result = db.clearAllPlayers();
    appendAudit('players.clear', { via: 'reset' });
    return res.json({ message: 'All players cleared', state: result.state });
  }
  const targetMode = mode === 'clear' ? 'clear' : mode === 'official' ? 'official' : 'pre-auction';
  const newState = db.reset(targetMode as any);
  appendAudit('auction.reset', { mode: targetMode });
  res.json({ message: `Auction reset to ${targetMode} mode`, state: newState });
});

// Initialize / Create a brand-new auction event (Admin)
apiRouter.post('/auction/create-new', (req: Request, res: Response) => {
  try {
    const newState = db.createNewAuction(req.body);
    appendAudit('auction.create_new', { tournamentName: req.body?.tournamentName });
    res.json({ message: 'New auction created successfully', state: newState });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Bulk CSV Import (Players)
apiRouter.post('/import/csv', (req: Request, res: Response) => {
  const { csvText, replaceExisting } = req.body;
  if (!csvText || typeof csvText !== 'string') {
    return res.status(400).json({ error: 'csvText is required' });
  }
  const result = db.importPlayersFromCSV(csvText, Boolean(replaceExisting));
  res.json({ ...result, state: db.getState() });
});

// Bulk import of fully edited player rows (from the review/edit import table)
apiRouter.post('/import/players', (req: Request, res: Response) => {
  const { players, replaceExisting } = req.body || {};
  if (!Array.isArray(players)) {
    return res.status(400).json({ error: 'players array is required' });
  }
  const result = db.importPlayerObjects(players, Boolean(replaceExisting));
  res.json({ ...result, state: db.getState() });
});

// Fetch an external / Google Drive player photo link server-side (bypasses CORS) and return a base64 data URI
apiRouter.post('/import/fetch-photo', async (req: Request, res: Response) => {
  const rawUrl = String(req.body?.url || '').trim();
  const result = await fetchExternalPhotoData(rawUrl);
  if ('dataUri' in result) {
    return res.json({ ok: true, dataUri: result.dataUri });
  }
  return res.status(result.status).json({
    ok: false,
    ...(result.privateDrive ? { reason: 'private' } : {}),
    message: result.message,
  });
});

// Import players legacy
apiRouter.post('/import', (req: Request, res: Response) => {
  const { players } = req.body;
  if (!Array.isArray(players)) {
    return res.status(400).json({ error: 'players array is required' });
  }
  const result = db.importPlayers(players);
  res.json({ message: `Imported ${result.count} players`, state: db.getState() });
});

// Export CSV & Data
apiRouter.get('/export/csv', (req: Request, res: Response) => {
  const { type } = req.query;
  const state = db.getState();

  const escapeCsv = (value: string | number | null | undefined): string => {
    const str = String(value ?? '');
    return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };

  if (type === 'players_with_photos' || type === 'players_photos') {
    const teamNameById = new Map(state.teams.map(t => [t.id, t.name]));
    const host = req.get('host');
    const origin = host ? `${req.protocol}://${host}` : '';
    const headers = [
      'SR No',
      'ID',
      'Code',
      'Name',
      'Role',
      'Village',
      'Base Price',
      'Status',
      'Purchased By Team',
      'Sold Price',
      'Photo',
    ];
    const sorted = [...state.players].sort((a, b) => (a.srNo || a.id) - (b.srNo || b.id));
    const rows = sorted.map((p, idx) => {
      const sr = p.srNo || idx + 1;
      const teamName = p.soldToTeamId ? teamNameById.get(p.soldToTeamId) || '' : '';
      const rawPhoto = (p.photoUrl || p.photo || '').trim().replace(/[\r\n]+/g, '');
      const photo = rawPhoto.startsWith('/') && origin ? `${origin}${rawPhoto}` : rawPhoto;
      return [
        sr,
        p.id,
        p.code,
        p.name,
        p.role,
        p.village || '',
        p.basePrice ?? '',
        p.status,
        teamName,
        p.soldPrice || 0,
        photo,
      ]
        .map(escapeCsv)
        .join(',');
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="players_with_photos.csv"');
    return res.send('\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\n'));
  }

  if (type === 'players_registration' || type === 'players_simple' || type === 'players_basic') {
    const headers = 'SR no,name,role,village\n';
    const rows = state.players
      .map((p, idx) => {
        const sr = p.srNo || idx + 1;
        const village = (p.village || '').replace(/"/g, '""');
        const name = p.name.replace(/"/g, '""');
        return `${sr},"${name}","${p.role}","${village}"`;
      })
      .join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="players_registration_list.csv"');
    return res.send('\uFEFF' + headers + rows);
  }

  if (type === 'history') {
    const headers = 'Time,Auction Order,Player ID,Player Name,Role,Purchased By Team,Sold Price (Points),Penalty Charge (INR)\n';
    const rows = state.transactions
      .map(
        t =>
          `"${t.timestamp}",${t.auctionOrder},"P${t.playerId.toString().padStart(3, '0')}","${t.playerName}","${t.role}","${t.teamName}",${t.soldPrice},${t.committeeCharge}`
      )
      .join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="cricket_auction_history.csv"');
    return res.send(headers + rows);
  }

  if (type === 'squads') {
    const headers = 'Team Name,Short Code,Squad Count,Points Spent,Points Remaining,Player Name,Role,Sold Price (Points)\n';
    const lines: string[] = [];
    state.teams.forEach(team => {
      const squad = state.players.filter(p => p.soldToTeamId === team.id);
      if (squad.length === 0) {
        lines.push(`"${team.name}","${team.shortCode}",0,0,${team.pointsRemaining},"NO PLAYERS YET","",""`);
      } else {
        squad.forEach(p => {
          lines.push(`"${team.name}","${team.shortCode}",${squad.length},${team.totalPointsSpent},${team.pointsRemaining},"${p.name}","${p.role}",${p.soldPrice}`);
        });
      }
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="cricket_team_squads.csv"');
    return res.send(headers + lines.join('\n'));
  }

  // Default export: All players with allocation
  const headers = 'Player ID,Code,Player Name,Role,Status,Team,Sold Price (Points)\n';
  const rows = state.players
    .map(p => {
      const team = p.soldToTeamId ? state.teams.find(t => t.id === p.soldToTeamId)?.name : 'UNSOLD/AVAILABLE';
      return `${p.id},"${p.code}","${p.name}","${p.role}","${p.status}","${team}",${p.soldPrice}`;
    })
    .join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="cricket_auction_players.csv"');
  res.send(headers + rows);
});

// Standalone Single-File HTML Export (can be opened offline anywhere)
apiRouter.get('/export/html', (req: Request, res: Response) => {
  const state = db.getState();
  const isView = req.query.view === '1';
  const html = generateStandaloneAuctionHTML(state);

  const rawHtmlFilename = (req.query.filename as string) || 'myauctionkpl';
  const htmlFilename = rawHtmlFilename.endsWith('.html') ? rawHtmlFilename : `${rawHtmlFilename}.html`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (!isView) {
    res.setHeader('Content-Disposition', `attachment; filename="${htmlFilename}"`);
  }
  return res.send(html);
});

// Direct export for myauctionkpl.html
apiRouter.get('/export/myauctionkpl.html', (req: Request, res: Response) => {
  const state = db.getState();
  const html = generateStandaloneAuctionHTML(state);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="myauctionkpl.html"');
  return res.send(html);
});

// Restore auction database from uploaded JSON backup
apiRouter.post('/restore/json', (req: Request, res: Response) => {
  try {
    const result = db.restoreFromJson(req.body);
    if (!result.success) {
      return res.status(400).json(result);
    }
    appendAudit('backup.restore', {
      players: result.state.players.length,
      teams: result.state.teams.length,
      transactions: result.state.transactions.length,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Restore failed', state: db.getState() });
  }
});

// List server-side emergency backup snapshots
apiRouter.get('/backup/snapshots', (req: Request, res: Response) => {
  try {
    const snapshots = db.listBackupSnapshots();
    res.json({ ok: true, snapshots });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message || 'Failed to list snapshots' });
  }
});

// Create a timestamped emergency snapshot on the server
apiRouter.post('/backup/snapshot', (req: Request, res: Response) => {
  try {
    const label = String(req.body?.label || 'manual');
    const snapshot = db.createBackupSnapshot(label);
    appendAudit('backup.snapshot', { name: snapshot.name });
    res.json({
      ok: true,
      snapshot,
      snapshots: db.listBackupSnapshots(),
      message: `Saved emergency snapshot ${snapshot.name}`,
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, message: err.message || 'Failed to create snapshot' });
  }
});

// Download a specific server-side backup snapshot
apiRouter.get('/backup/snapshots/:name', (req: Request, res: Response) => {
  const content = db.getBackupSnapshotContent(req.params.name);
  if (!content) {
    return res.status(404).json({ ok: false, message: 'Snapshot not found' });
  }
  const safeName = req.params.name.replace(/[^a-zA-Z0-9_.-]/g, '');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  return res.send(content);
});

// Restore directly from a server-side backup snapshot
apiRouter.post('/backup/snapshots/:name/restore', (req: Request, res: Response) => {
  const result = db.restoreBackupSnapshot(req.params.name);
  if (!result.success) {
    return res.status(400).json(result);
  }
  appendAudit('backup.restore_snapshot', { name: req.params.name });
  return res.json(result);
});

// Save current auction database on server with requested file name (e.g. myauctionkpl.json)
apiRouter.post('/save-file', (req: Request, res: Response) => {
  try {
    const rawFileName = req.body?.fileName || req.body?.filename || 'myauctionkpl';
    const savedName = db.saveCustomFile(rawFileName);
    return res.json({
      success: true,
      fileName: savedName,
      message: `Auction database saved as ${savedName} on server!`,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'Failed to save file' });
  }
});

// JSON Backup Export with filename query or default to myauctionkpl.json
apiRouter.get('/export/json', (req: Request, res: Response) => {
  const payload = db.getFullBackupPayload();
  const rawFilename = (req.query.filename as string) || 'myauctionkpl';
  const cleanBase = rawFilename.replace(/[^a-zA-Z0-9_.-]/g, '').trim() || 'myauctionkpl';
  const filename = cleanBase.endsWith('.json') ? cleanBase : `${cleanBase}.json`;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(JSON.stringify(payload, null, 2));
});

// Direct export for myauctionkpl.json
apiRouter.get('/export/myauctionkpl', (req: Request, res: Response) => {
  const payload = db.getFullBackupPayload();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="myauctionkpl.json"');
  return res.send(JSON.stringify(payload, null, 2));
});
