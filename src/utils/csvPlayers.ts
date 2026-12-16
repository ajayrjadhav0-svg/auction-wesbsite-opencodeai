import { FullAuctionState, ImportPlayerRow, Player, PlayerRole, Team } from '../types';
import { normalizePhotoValue } from './photoUtils';

/**
 * Parses raw CSV/text roster data (including Google Forms CSV exports) into
 * editable import rows used by the admin bulk-import table.
 *
 * Recognised headers (including full Google Form questions):
 * - ID / SR / SR NO / Serial No / Token No
 * - NAME / Player Name / Full Name / Your Name
 * - ROLE / Playing Role / Category / Skill
 * - VILLAGE / City / Town / Location / Hometown / Address
 * - BASE PRICE / Price / Reserve
 * - PHOTO / Photo URL / Image / Upload Photo / Passport Photo / Profile Picture
 * - Automatically ignores Google Forms "Timestamp" column and auto-detects
 *   Google Drive / http photo URL columns if the question title is custom.
 */

export type ImportFieldKey = 'id' | 'name' | 'role' | 'village' | 'basePrice' | 'photo';

export interface ImportFieldSelection {
  id: boolean;
  name: boolean;
  role: boolean;
  village: boolean;
  basePrice: boolean;
  photo: boolean;
}

export interface ImportFieldDef {
  key: ImportFieldKey;
  label: string;
  hint: string;
  /** A player cannot be imported without a name. */
  required?: boolean;
}

/** Fields an admin can toggle on/off while importing, in display order. */
export const IMPORT_FIELDS: ImportFieldDef[] = [
  { key: 'name', label: 'Name', hint: 'Player full name', required: true },
  { key: 'id', label: 'ID / Sr No', hint: 'Roster / jersey order number' },
  { key: 'role', label: 'Role', hint: 'Batsman, Bowler, All-Rounder or Wicket-Keeper' },
  { key: 'village', label: 'Village', hint: 'Home town / village' },
  { key: 'basePrice', label: 'Base Price', hint: 'Starting reserve price' },
  { key: 'photo', label: 'Photo', hint: 'Image or Google Drive link from CSV / Google Forms' },
];

export const DEFAULT_IMPORT_FIELDS: ImportFieldSelection = {
  id: true,
  name: true,
  role: true,
  village: true,
  basePrice: true,
  photo: true,
};

let rowKeyCounter = 0;
export function newRowKey(): string {
  rowKeyCounter += 1;
  return `row_${Date.now().toString(36)}_${rowKeyCounter}`;
}

/** Splits one CSV line, honouring double quotes and escaped quotes. */
export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  result.push(cur.trim());
  return result;
}

export function normalizeRole(raw?: string): PlayerRole {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('wk') || lower.includes('keep') || lower.includes('यष्टिरक्षक') || lower.includes('यष्टीरक्षक')) {
    return 'Wicket-Keeper';
  }
  if (lower.includes('bat') || lower.includes('फलंदाज')) return 'Batsman';
  if (lower.includes('bowl') || lower.includes('गोलंदाज')) return 'Bowler';
  if (lower.includes('all') && lower.includes('round')) return 'All-Rounder';
  if (lower.includes('allround') || lower.includes('ar') || lower.includes('alr') || lower.includes('अष्टपैलू')) return 'All-Rounder';
  return 'All-Rounder';
}

const EXACT_HEADER_TOKENS = new Set([
  'id', 'srno', 'sr', 'no', 'slno', 'playerid', 'name', 'playername', 'player',
  'role', 'village', 'city', 'town', 'location', 'price', 'baseprice', 'photo',
  'photourl', 'image', 'timestamp', 'email', 'emailaddress',
]);

function looksLikeHeaderRow(lowerCells: string[]): boolean {
  if (lowerCells.some((h) => EXACT_HEADER_TOKENS.has(h))) return true;
  // Also match Google Forms full question headers like "Enter your full name", "Upload player photo"
  const keywordMatches = lowerCells.filter((h) =>
    /(timestamp|fullname|playername|yourname|playingrole|village|hometown|native|upload.*photo|passport.*photo|profilepic|photolink|photourl|drivelink|baseprice)/.test(
      h
    ) ||
    /\b(name|role|village|photo|image|picture)\b/.test(h)
  ).length;
  return keywordMatches >= 2;
}

export function parsePlayerCsv(
  csvText: string,
  fields: ImportFieldSelection = DEFAULT_IMPORT_FIELDS
): ImportPlayerRow[] {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  let idCol = -1;
  let srCol = -1;
  let nameCol = -1;
  let roleCol = -1;
  let villageCol = -1;
  let priceCol = -1;
  let photoCol = -1;

  let startIndex = 0;
  const firstParts = parseCsvLine(lines[0]);
  const lowerFirst = firstParts.map((p) => p.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const isHeader = looksLikeHeaderRow(lowerFirst);

  if (isHeader) {
    startIndex = 1;
    lowerFirst.forEach((h, idx) => {
      // Explicitly skip Google Forms Timestamp / Email / Phone columns
      if (h === 'timestamp' || h.includes('timestamp') || h.includes('email')) {
        return;
      }
      if (h === 'id' || h === 'playerid' || h === 'no' || h === 'slno' || h === 'serialno' || h === 'serialnumber') {
        idCol = idx;
      } else if (h === 'sr' || h === 'srno' || h === 'tokenno' || h === 'token') {
        srCol = idx;
      } else if (
        photoCol === -1 &&
        (h.includes('photo') ||
          h.includes('image') ||
          h.includes('picture') ||
          h.includes('pic') ||
          h.includes('avatar') ||
          h.includes('selfie') ||
          h.includes('passport') ||
          h.includes('upload') ||
          h.includes('drivelink'))
      ) {
        photoCol = idx;
      } else if (
        nameCol === -1 &&
        (h.includes('name') || h === 'player') &&
        !h.includes('village') &&
        !h.includes('city') &&
        !h.includes('team')
      ) {
        nameCol = idx;
      } else if (
        roleCol === -1 &&
        (h.includes('role') || h.includes('category') || h.includes('skill') || h.includes('position'))
      ) {
        roleCol = idx;
      } else if (
        villageCol === -1 &&
        (h.includes('village') ||
          h.includes('city') ||
          h.includes('town') ||
          h.includes('location') ||
          h.includes('hometown') ||
          h.includes('native') ||
          h.includes('taluka') ||
          h.includes('address') ||
          h.includes('place'))
      ) {
        villageCol = idx;
      } else if (priceCol === -1 && (h.includes('price') || h.includes('reserve'))) {
        priceCol = idx;
      }
    });
  }

  // Auto-detect a photo URL column from sample data rows if header didn't match (e.g. custom Google Form question)
  if (photoCol === -1) {
    const sampleLimit = Math.min(lines.length, startIndex + 10);
    for (let r = startIndex; r < sampleLimit; r++) {
      const parts = parseCsvLine(lines[r]);
      const urlIdx = parts.findIndex((cell) =>
        /^https?:\/\/(drive\.google\.com|docs\.google\.com|lh3\.googleusercontent\.com|drive\.usercontent\.google\.com|\S+\.(jpg|jpeg|png|webp))/i.test(
          cell.trim()
        )
      );
      if (urlIdx !== -1 && urlIdx !== nameCol && urlIdx !== roleCol && urlIdx !== villageCol) {
        photoCol = urlIdx;
        break;
      }
    }
  }

  if (nameCol === -1) {
    // No header detected: fall back to positional columns.
    if (firstParts.length >= 4) {
      idCol = 0;
      nameCol = 1;
      roleCol = 2;
      villageCol = 3;
    } else if (firstParts.length === 3) {
      const firstIsNum = /^\d+$/.test(firstParts[0].replace(/\D/g, ''));
      if (firstIsNum) {
        idCol = 0;
        nameCol = 1;
        roleCol = 2;
      } else {
        nameCol = 0;
        roleCol = 1;
        villageCol = 2;
      }
    } else if (firstParts.length === 2) {
      nameCol = 0;
      roleCol = 1;
    } else {
      nameCol = 0;
    }
  }

  const rows: ImportPlayerRow[] = [];

  for (let i = startIndex; i < lines.length; i++) {
    const parts = parseCsvLine(lines[i]);
    if (parts.length === 0 || !parts.some((p) => p.length > 0)) continue;

    const rawName = nameCol >= 0 && parts[nameCol] ? parts[nameCol] : '';
    if (!rawName.trim()) continue;

    let id: number | null = null;
    if (fields.id) {
      const idSource = (srCol >= 0 ? parts[srCol] : '') || (idCol >= 0 ? parts[idCol] : '');
      const numOnly = (idSource || '').replace(/[^0-9]/g, '');
      if (numOnly) {
        const parsed = parseInt(numOnly, 10);
        if (!isNaN(parsed) && parsed > 0) id = parsed;
      }
    }

    const role = fields.role ? normalizeRole(roleCol >= 0 ? parts[roleCol] : '') : 'All-Rounder';
    const village =
      fields.village && villageCol >= 0 && parts[villageCol] ? parts[villageCol].trim() : '';
    const basePrice =
      fields.basePrice && priceCol >= 0 && parts[priceCol]
        ? parts[priceCol].replace(/[^0-9]/g, '')
        : '';
    const photoUrlRaw =
      fields.photo && photoCol >= 0 && parts[photoCol] ? parts[photoCol].trim() : '';
    const { photoUrl, photoHint } = normalizePhotoValue(photoUrlRaw);

    rows.push({
      key: newRowKey(),
      id,
      srNo: id !== null ? id : null,
      name: rawName.trim().toUpperCase(),
      role,
      village: village.toUpperCase(),
      basePrice,
      photoUrl,
      photoHint: photoHint || undefined,
      fromCsv: true,
    });
  }

  return rows;
}

export function makeBlankRow(): ImportPlayerRow {
  return {
    key: newRowKey(),
    id: null,
    srNo: null,
    name: '',
    role: 'All-Rounder',
    village: '',
    basePrice: '',
    photoUrl: '',
  };
}

export function buildSampleCsv(): string {
  return [
    'ID,NAME,ROLE,VILLAGE,BASE PRICE,PHOTO',
    '1,ROHIT SHARMA,Batsman,Mumbai,500,',
    '2,JASPRIT BUMRAH,Bowler,Ahmedabad,500,',
    '3,RISHABH PANT,Wicket-Keeper,Roorkee,500,',
    '4,RAVINDRA JADEJA,All-Rounder,Jamnagar,500,',
  ].join('\n');
}

/** Escapes one CSV cell per RFC 4180 so embedded data URIs, commas, and quotes stay intact. */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Resolves a player photo to a clean single-line URL or data URI for CSV export. */
export function formatPlayerPhotoForCsv(player: Player, origin?: string): string {
  const raw = (player.photoUrl || player.photo || '').trim().replace(/[\r\n]+/g, '');
  if (!raw) return '';
  if (raw.startsWith('/') && origin) {
    return `${origin.replace(/\/+$/, '')}${raw}`;
  }
  return raw;
}

/**
 * Builds a complete CSV of player data. When `includePhotos` is true, appends
 * Village, Base Price, and Photo (data URI or URL) in a format that also
 * round-trips directly back into `parsePlayerCsv`.
 */
export function buildPlayersCsv(
  players: Player[],
  teams: Team[],
  options: { includePhotos?: boolean; origin?: string } = {}
): string {
  const { includePhotos = true, origin } = options;
  const teamNameById = new Map(teams.map((t) => [t.id, t.name]));
  const sorted = [...players].sort((a, b) => (a.srNo || a.id) - (b.srNo || b.id));

  if (includePhotos) {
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
    const rows = sorted.map((p, idx) => {
      const sr = p.srNo || idx + 1;
      const teamName = p.soldToTeamId ? teamNameById.get(p.soldToTeamId) || '' : '';
      const photo = formatPlayerPhotoForCsv(p, origin);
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
        .map(escapeCsvCell)
        .join(',');
    });
    return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  }

  const headers = [
    'Player ID',
    'Code',
    'Player Name',
    'Role',
    'Status',
    'Purchased By Team',
    'Sold Price (Points)',
  ];
  const rows = sorted.map((p) => {
    const teamName = p.soldToTeamId
      ? teamNameById.get(p.soldToTeamId) || 'AVAILABLE/UNSOLD'
      : 'AVAILABLE/UNSOLD';
    return [p.id, p.code, p.name, p.role, p.status, teamName, p.soldPrice]
      .map(escapeCsvCell)
      .join(',');
  });
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

/** Triggers a UTF-8 BOM CSV file download so Microsoft Excel opens special characters cleanly. */
export function downloadCsvContent(csvContent: string, fileName: string): void {
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function safeCsvSlug(str: string): string {
  return (
    (str || 'cricket_auction')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'cricket_auction'
  );
}

/**
 * Downloads or shares (via Web Share API file sharing, falling back to file
 * download when share sheets reject CSV files) a player roster CSV.
 */
export async function downloadOrSharePlayersCsv(
  state: FullAuctionState,
  mode: 'download' | 'share',
  options: { includePhotos?: boolean; fileNamePrefix?: string } = {}
): Promise<{ outcome: 'shared' | 'downloaded' | 'cancelled'; fileName: string }> {
  const includePhotos = options.includePhotos ?? true;
  const tournamentName = state.settings?.tournamentName || 'Cricket Auction';
  const prefix = options.fileNamePrefix
    ? safeCsvSlug(options.fileNamePrefix)
    : safeCsvSlug(tournamentName);
  const fileName = includePhotos
    ? `${prefix}_players_with_photos.csv`
    : `${prefix}_players.csv`;

  const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
  const csvContent = buildPlayersCsv(state.players || [], state.teams || [], {
    includePhotos,
    origin,
  });

  if (mode === 'share') {
    try {
      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const csvFile = new File([blob], fileName, { type: 'text/csv' });
      const nav: any = typeof navigator !== 'undefined' ? navigator : null;
      const title = `${tournamentName} - Player Data${includePhotos ? ' with Photos' : ''}`;
      if (nav && typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [csvFile] }))) {
        await nav.share({
          title,
          text: `${title} (${fileName})`,
          files: [csvFile],
        });
        return { outcome: 'shared', fileName };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { outcome: 'cancelled', fileName };
      }
      // Fall through to standard CSV download when file share is unsupported
    }
  }

  downloadCsvContent(csvContent, fileName);
  return { outcome: 'downloaded', fileName };
}
