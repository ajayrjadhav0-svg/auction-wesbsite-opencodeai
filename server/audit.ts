import fs from 'fs';
import path from 'path';

export interface AuditEntry {
  id: string;
  at: string;
  action: string;
  actor: 'admin';
  details?: Record<string, unknown>;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const AUDIT_FILE = path.join(DATA_DIR, 'audit-log.json');
const MAX_ENTRIES = 1000;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readEntries(): AuditEntry[] {
  try {
    if (!fs.existsSync(AUDIT_FILE)) return [];
    const raw = fs.readFileSync(AUDIT_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AuditEntry[]) : [];
  } catch {
    return [];
  }
}

function writeEntries(entries: AuditEntry[]) {
  ensureDataDir();
  fs.writeFileSync(AUDIT_FILE, JSON.stringify(entries.slice(-MAX_ENTRIES), null, 2), 'utf-8');
}

export function appendAudit(action: string, details?: Record<string, unknown>): AuditEntry {
  const entry: AuditEntry = {
    id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(),
    action,
    actor: 'admin',
    details,
  };
  try {
    const entries = readEntries();
    entries.push(entry);
    writeEntries(entries);
  } catch (err) {
    console.warn('[audit] Failed to append audit entry:', err);
  }
  return entry;
}

export function getAuditLog(limit = 200): AuditEntry[] {
  const safeLimit = Math.max(1, Math.min(1000, Number(limit) || 200));
  return readEntries().slice(-safeLimit).reverse();
}
