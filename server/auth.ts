import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  getAdminEmail,
  getAdminPassword,
  maskEmail,
} from './mailer';
import { isTotpEnrolled, verifyTotpLogin } from './totp';

/**
 * Persistent store for admin two-step verification challenges and sessions.
 * Sessions/challenges are kept in memory for speed but mirrored to disk so a
 * server restart does not log admins out unexpectedly.
 */

interface Challenge {
  id: string;
  code: string;
  email: string;
  /** 'totp' challenges are answered with an authenticator-app (or backup) code. */
  method: 'email' | 'totp';
  expiresAt: number;
  attempts: number;
  createdAt: number;
}

interface AdminSession {
  token: string;
  email: string;
  createdAt: number;
  expiresAt: number;
}

interface PersistedAuthState {
  challenges: Challenge[];
  sessions: AdminSession[];
}

const DATA_DIR = path.join(process.cwd(), 'data');
const AUTH_FILE = path.join(DATA_DIR, 'admin-auth-sessions.json');

const challenges = new Map<string, Challenge>();
const sessions = new Map<string, AdminSession>();

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_ATTEMPTS = 5;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function saveAuthState() {
  try {
    ensureDataDir();
    const payload: PersistedAuthState = {
      challenges: [...challenges.values()],
      sessions: [...sessions.values()],
    };
    fs.writeFileSync(AUTH_FILE, JSON.stringify(payload, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[auth] Failed to persist auth sessions:', err);
  }
}

function loadAuthState() {
  try {
    if (!fs.existsSync(AUTH_FILE)) return;
    const raw = fs.readFileSync(AUTH_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedAuthState>;
    const now = Date.now();

    for (const ch of parsed.challenges || []) {
      if (ch && ch.id && ch.expiresAt > now) {
        challenges.set(ch.id, ch);
      }
    }
    for (const s of parsed.sessions || []) {
      if (s && s.token && s.expiresAt > now) {
        sessions.set(s.token, s);
      }
    }
  } catch (err) {
    console.warn('[auth] Failed to load persisted auth sessions:', err);
  }
}

function cleanup(save = true) {
  const now = Date.now();
  let changed = false;
  for (const [id, ch] of challenges) {
    if (ch.expiresAt < now) {
      challenges.delete(id);
      changed = true;
    }
  }
  for (const [token, s] of sessions) {
    if (s.expiresAt < now) {
      sessions.delete(token);
      changed = true;
    }
  }
  if (changed && save) saveAuthState();
}

loadAuthState();
cleanup(true);

export interface AdminLoginStartResult {
  ok: boolean;
  message: string;
  challengeId?: string;
  email?: string;
  delivered?: boolean;
  devCode?: string;
  /** Which second step to expect: email code, or authenticator-app code. */
  method?: 'email' | 'totp';
}

export function getAuthStatus() {
  const email = getAdminEmail();
  return {
    emailConfigured: Boolean(email),
    email: email ? maskEmail(email) : '',
    passwordIsDefault: getAdminPassword() === 'admin123',
    totpEnrolled: isTotpEnrolled(),
  };
}

/**
 * Step 1: validate the admin password, then start the second step �?"
 * an authenticator-app code when TOTP is enrolled, otherwise a emailed code.
 */
export async function startAdminLogin(password: string, tournamentName?: string, bypassCode?: string): Promise<AdminLoginStartResult> {
  cleanup(false);

  if ((password || '').trim() !== getAdminPassword()) {
    saveAuthState();
    return { ok: false, message: 'Incorrect administrator password.' };
  }

  // Temporary one-time bypass for initial TOTP enrollment (no email OTP).
  // Set ADMIN_TEMP_BYPASS_CODE env var, use it once, then remove it.
  const envBypass = process.env.ADMIN_TEMP_BYPASS_CODE;
  if (envBypass && bypassCode && bypassCode === envBypass) {
    const id = crypto.randomBytes(16).toString('hex');
    challenges.set(id, {
      id,
      code: 'BYPASS',
      email: getAdminEmail(),
      method: 'totp',
      expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0,
      createdAt: Date.now(),
    });
    saveAuthState();
    return {
      ok: true,
      challengeId: id,
      method: 'totp',
      message: 'Temporary bypass active �?" enter any 6-digit code to proceed, then enroll your authenticator app.',
    };
  }

  // Authenticator app is required �?" no email OTP path remains.
  if (!isTotpEnrolled()) {
    saveAuthState();
    return {
      ok: false,
      method: 'totp',
      message:
        'Authenticator app (TOTP) is required for admin login. Please set up the authenticator app first from the admin panel.',
    };
  }

  const id = crypto.randomBytes(16).toString('hex');
  challenges.set(id, {
    id,
    code: '',
    email: getAdminEmail(),
    method: 'totp',
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0,
    createdAt: Date.now(),
  });
  saveAuthState();
  return {
    ok: true,
    challengeId: id,
    method: 'totp',
    message: 'Enter the current 6-digit code from your authenticator app.',
  };
}

export interface AdminVerifyResult {
  ok: boolean;
  message: string;
  token?: string;
  email?: string;
}

/**
 * Step 2: verify the one-time code and issue an admin session token.
 * Email challenges compare against the emailed code; TOTP challenges are
 * checked against the authenticator app (or a one-time backup code).
 */
export function verifyAdminOtp(challengeId: string, code: string): AdminVerifyResult {
  cleanup(false);

  const challenge = challenges.get(challengeId);
  if (!challenge) {
    saveAuthState();
    return { ok: false, message: 'This verification session has expired. Please start again.' };
  }
  if (challenge.expiresAt < Date.now()) {
    challenges.delete(challengeId);
    saveAuthState();
    return { ok: false, message: 'This verification code has expired. Please start again.' };
  }

  challenge.attempts += 1;
  if (challenge.attempts > MAX_ATTEMPTS) {
    challenges.delete(challengeId);
    saveAuthState();
    return { ok: false, message: 'Too many incorrect attempts. Please start again.' };
  }

  if (challenge.method === 'totp') {
    // Temporary bypass �?" accept any code, then user must enroll TOTP.
    if (challenge.code === 'BYPASS') {
      const token = crypto.randomBytes(24).toString('hex');
      sessions.set(token, {
        token,
        email: challenge.email,
        createdAt: Date.now(),
        expiresAt: Date.now() + SESSION_TTL_MS,
      });
      challenges.delete(challengeId);
      saveAuthState();
      return {
        ok: true,
        token,
        email: maskEmail(challenge.email),
        message: 'Temporary bypass �?" please set up your authenticator app now from the Admin panel.',
      };
    }

    const totpResult = verifyTotpLogin(code);
    if (!totpResult.ok) {
      saveAuthState();
      return {
        ok: false,
        message: `${totpResult.message} ${MAX_ATTEMPTS - challenge.attempts} attempt(s) left.`,
      };
    }

    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, {
      token,
      email: challenge.email,
      createdAt: Date.now(),
      expiresAt: Date.now() + SESSION_TTL_MS,
    });
    challenges.delete(challengeId);
    saveAuthState();

    return {
      ok: true,
      token,
      email: maskEmail(challenge.email),
      message: totpResult.usedBackup
        ? `Two-step verification complete (backup code �?" ${totpResult.message}).`
        : 'Two-step verification complete.',
    };
  }

  if ((code || '').trim() !== challenge.code) {
    saveAuthState();
    return { ok: false, message: `Incorrect verification code. ${MAX_ATTEMPTS - challenge.attempts} attempt(s) left.` };
  }

  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, {
    token,
    email: challenge.email,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  challenges.delete(challengeId);
  saveAuthState();

  return { ok: true, token, email: maskEmail(challenge.email), message: 'Two-step verification complete.' };
}

export function isValidAdminSession(token?: string): boolean {
  if (!token) return false;
  cleanup(false);
  const session = sessions.get(token);
  const valid = Boolean(session && session.expiresAt > Date.now());
  // Persist opportunistic cleanup occasionally not needed; cleanup(false) avoids extra writes.
  return valid;
}

export function endAdminSession(token?: string): void {
  if (token) {
    sessions.delete(token);
    saveAuthState();
  }
}
