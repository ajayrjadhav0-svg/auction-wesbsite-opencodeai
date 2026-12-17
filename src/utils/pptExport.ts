import PptxGenJS from 'pptxgenjs';
import { FullAuctionState, Player } from '../types';
import { formatPoints } from './formatters';
import {
  resolvePlayerPhotosAsJpegMap,
  safeExportSlug,
  shareOrDownloadBlob,
} from './playerPhotoLoader';

export interface PptGenerationOptions {
  fileNamePrefix?: string;
}

const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

function truncateText(value: string, maxLen: number): string {
  const s = (value || '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1)}…`;
}

function getStatusColors(status: Player['status']): { text: string; fill: string } {
  switch (status) {
    case 'SOLD':
      return { text: '047857', fill: 'ECFDF5' };
    case 'UNSOLD':
      return { text: 'B45309', fill: 'FFFBEB' };
    case 'ICON':
      return { text: '6D28D9', fill: 'F5F3FF' };
    default:
      return { text: '334155', fill: 'F1F5F9' };
  }
}

/**
 * Generates a 16:9 PowerPoint (.pptx) deck containing all players alongside
 * their photos, SR No, Code, Role, Village, Base Price, and Status/Team for
 * Team Owner player identification.
 */
export async function buildPlayersCatalogPpt(
  state: FullAuctionState,
  options: PptGenerationOptions = {}
): Promise<{ pptx: PptxGenJS; fileName: string; title: string }> {
  const tournamentName = state.settings?.tournamentName || 'Cricket League Auction';
  const slug = safeExportSlug(options.fileNamePrefix || tournamentName);
  const fileName = `${slug}_players_with_photos.pptx`;
  const title = `${tournamentName} - Player Identification Deck`;

  const players = [...(state.players || [])].sort(
    (a, b) => (a.srNo || a.id) - (b.srNo || b.id)
  );
  const teams = state.teams || [];
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const photoMap = await resolvePlayerPhotosAsJpegMap(players, {
    size: 400,
    quality: 0.84,
  });

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9'; // 10" x 5.625"
  pptx.author = tournamentName;
  pptx.title = title;
  pptx.subject = 'Player Identification Catalog with Photos';

  const dateStr = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  // ── Slide 1: Cover Slide ─────────────────────────────────────────────────
  const cover = pptx.addSlide();
  cover.background = { color: '0F172A' };

  cover.addShape('rect', {
    x: 0,
    y: 0,
    w: 10,
    h: 0.14,
    fill: { color: '4F46E5' },
  });

  cover.addText('TEAM OWNER HANDOUT • PLAYER IDENTIFICATION', {
    x: 0.7,
    y: 1.0,
    w: 8.6,
    h: 0.35,
    fontFace: 'Arial',
    fontSize: 12,
    bold: true,
    color: 'A5B4FC',
    charSpacing: 2,
  });

  cover.addText(tournamentName.toUpperCase(), {
    x: 0.7,
    y: 1.45,
    w: 8.6,
    h: 0.9,
    fontFace: 'Arial',
    fontSize: 32,
    bold: true,
    color: 'FFFFFF',
  });

  cover.addText('Complete Player Roster with Photos, Roles, Villages & Reserve Prices', {
    x: 0.7,
    y: 2.35,
    w: 8.6,
    h: 0.4,
    fontFace: 'Arial',
    fontSize: 15,
    color: 'CBD5E1',
  });

  const coverStats = [
    { label: 'TOTAL PLAYERS', value: String(players.length) },
    { label: 'PHOTOS INCLUDED', value: String(photoMap.size) },
    { label: 'TEAMS', value: String(teams.length) },
    {
      label: 'DEFAULT BASE',
      value: `${formatPoints(state.settings?.defaultReservePrice || 0)} pts`,
    },
  ];

  coverStats.forEach((stat, idx) => {
    const bx = 0.7 + idx * 2.2;
    cover.addShape('roundRect', {
      x: bx,
      y: 3.15,
      w: 2.0,
      h: 1.15,
      rectRadius: 0.08,
      fill: { color: '1E293B' },
      line: { color: '334155', width: 1 },
    });
    cover.addText(stat.label, {
      x: bx + 0.15,
      y: 3.3,
      w: 1.7,
      h: 0.3,
      fontFace: 'Arial',
      fontSize: 9.5,
      bold: true,
      color: '94A3B8',
    });
    cover.addText(stat.value, {
      x: bx + 0.15,
      y: 3.62,
      w: 1.7,
      h: 0.5,
      fontFace: 'Arial',
      fontSize: 20,
      bold: true,
      color: 'FFFFFF',
    });
  });

  cover.addText(`Generated on ${dateStr}`, {
    x: 0.7,
    y: 4.95,
    w: 8.6,
    h: 0.3,
    fontFace: 'Arial',
    fontSize: 10.5,
    color: '94A3B8',
  });

  // ── Slides 2..N+1: One Player per Slide ─────────────────────────────────
  const totalSlides = Math.max(1, players.length);

  if (players.length === 0) {
    const emptySlide = pptx.addSlide();
    emptySlide.background = { color: 'F8FAFC' };
    emptySlide.addText('No players registered yet.', {
      x: 0.7,
      y: 2.4,
      w: 8.6,
      h: 0.5,
      fontFace: 'Arial',
      fontSize: 18,
      color: '64748B',
      align: 'center',
    });
  }

  players.forEach((p, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: 'F8FAFC' };

    const sr = p.srNo || idx + 1;
    const stripColors = getStatusColors(p.status);
    const basePts = p.basePrice ?? state.settings?.defaultReservePrice ?? 0;
    const team = p.soldToTeamId ? teamById.get(p.soldToTeamId) : undefined;

    // Header bar
    slide.addShape('rect', {
      x: 0,
      y: 0,
      w: 10,
      h: 0.56,
      fill: { color: '0F172A' },
    });
    slide.addShape('rect', {
      x: 0,
      y: 0.56,
      w: 10,
      h: 0.05,
      fill: { color: '4F46E5' },
    });

    slide.addText(`${tournamentName.toUpperCase()}  •  PLAYER IDENTIFICATION`, {
      x: 0.4,
      y: 0.11,
      w: 6.4,
      h: 0.34,
      fontFace: 'Arial',
      fontSize: 13,
      bold: true,
      color: 'FFFFFF',
    });

    slide.addText(`Player ${idx + 1} of ${players.length}   |   Slide ${idx + 2}/${totalSlides + 1}`, {
      x: 6.8,
      y: 0.11,
      w: 2.8,
      h: 0.34,
      fontFace: 'Arial',
      fontSize: 10,
      color: 'C7D2FE',
      align: 'right',
    });

    // Main Player Profile Card
    slide.addShape('roundRect', {
      x: 0.45,
      y: 0.82,
      w: 9.1,
      h: 4.46,
      rectRadius: 0.12,
      fill: { color: 'FFFFFF' },
      line: { color: 'CBD5E1', width: 1.25 },
    });

    // Large Photo Frame (left)
    const photoX = 0.72;
    const photoY = 1.08;
    const photoSize = 3.55;
    const jpegDataUri = photoMap.get(p.id);

    slide.addShape('roundRect', {
      x: photoX - 0.06,
      y: photoY - 0.06,
      w: photoSize + 0.12,
      h: photoSize + 0.12,
      rectRadius: 0.12,
      fill: { color: 'F1F5F9' },
      line: { color: 'E2E8F0', width: 1 },
    });

    if (jpegDataUri) {
      slide.addImage({
        data: jpegDataUri.replace(/^data:/, ''),
        x: photoX,
        y: photoY,
        w: photoSize,
        h: photoSize,
        rounding: true,
      });
    } else {
      slide.addShape('roundRect', {
        x: photoX,
        y: photoY,
        w: photoSize,
        h: photoSize,
        rectRadius: 0.1,
        fill: { color: 'EEF2FF' },
        line: { color: 'C7D2FE', width: 1 },
      });
      slide.addText((p.name || 'P').trim().charAt(0).toUpperCase(), {
        x: photoX,
        y: photoY,
        w: photoSize,
        h: photoSize,
        fontFace: 'Arial',
        fontSize: 78,
        bold: true,
        color: '4F46E5',
        align: 'center',
        valign: 'middle',
      });
    }

    // Status pill under photo
    slide.addShape('roundRect', {
      x: photoX,
      y: 4.74,
      w: photoSize,
      h: 0.36,
      rectRadius: 0.08,
      fill: { color: stripColors.fill },
      line: { color: stripColors.text, width: 0.75 },
    });
    slide.addText(`STATUS: ${p.status}`, {
      x: photoX,
      y: 4.74,
      w: photoSize,
      h: 0.36,
      fontFace: 'Arial',
      fontSize: 11.5,
      bold: true,
      color: stripColors.text,
      align: 'center',
      valign: 'middle',
    });

    // Right Column: Player Details
    const dx = 4.62;
    const dw = 4.65;

    // SR No & Code badge
    slide.addShape('roundRect', {
      x: dx,
      y: 1.08,
      w: 2.6,
      h: 0.38,
      rectRadius: 0.08,
      fill: { color: 'EEF2FF' },
      line: { color: 'C7D2FE', width: 1 },
    });
    slide.addText(`SR NO #${sr}   •   ${p.code}`, {
      x: dx,
      y: 1.08,
      w: 2.6,
      h: 0.38,
      fontFace: 'Arial',
      fontSize: 12,
      bold: true,
      color: '4F46E5',
      align: 'center',
      valign: 'middle',
    });

    // Player Name
    slide.addText(truncateText((p.name || '').toUpperCase(), 42), {
      x: dx,
      y: 1.56,
      w: dw,
      h: 0.95,
      fontFace: 'Arial',
      fontSize: 26,
      bold: true,
      color: '0F172A',
      valign: 'top',
    });

    // Info Grid (Role, Village, Base Price)
    const detailRows: Array<{ label: string; value: string }> = [
      { label: 'PLAYING ROLE', value: p.role || 'All-Rounder' },
      { label: 'VILLAGE / HOMETOWN', value: p.village ? p.village : 'Not specified' },
      { label: 'BASE RESERVE PRICE', value: `${formatPoints(basePts)} pts` },
    ];

    detailRows.forEach((row, rIdx) => {
      const ry = 2.62 + rIdx * 0.58;
      slide.addShape('roundRect', {
        x: dx,
        y: ry,
        w: dw,
        h: 0.48,
        rectRadius: 0.07,
        fill: { color: 'F8FAFC' },
        line: { color: 'E2E8F0', width: 0.8 },
      });
      slide.addText(row.label, {
        x: dx + 0.16,
        y: ry + 0.05,
        w: 1.85,
        h: 0.38,
        fontFace: 'Arial',
        fontSize: 9.5,
        bold: true,
        color: '64748B',
        valign: 'middle',
      });
      slide.addText(truncateText(row.value, 28), {
        x: dx + 2.02,
        y: ry + 0.05,
        w: dw - 2.16,
        h: 0.38,
        fontFace: 'Arial',
        fontSize: 13,
        bold: true,
        color: '0F172A',
        align: 'right',
        valign: 'middle',
      });
    });

    // Auction Result / Team Strip at bottom-right
    const auctionBoxY = 4.42;
    const auctionLabel =
      p.status === 'SOLD' && team
        ? `SOLD TO: ${team.name.toUpperCase()} (${team.shortCode})   •   ${formatPoints(p.soldPrice || 0)} pts`
        : p.status === 'UNSOLD'
        ? 'UNSOLD IN INITIAL ROUND — ELIGIBLE FOR RE-AUCTION'
        : `AVAILABLE IN POOL   •   MIN BID ${formatPoints(basePts)} pts`;

    slide.addShape('roundRect', {
      x: dx,
      y: auctionBoxY,
      w: dw,
      h: 0.68,
      rectRadius: 0.08,
      fill: { color: stripColors.fill },
      line: { color: stripColors.text, width: 1 },
    });
    slide.addText(auctionLabel, {
      x: dx + 0.14,
      y: auctionBoxY,
      w: dw - 0.28,
      h: 0.68,
      fontFace: 'Arial',
      fontSize: 12,
      bold: true,
      color: stripColors.text,
      align: 'center',
      valign: 'middle',
    });
  });

  return { pptx, fileName, title };
}

/**
 * Generates and downloads or shares a PowerPoint (.pptx) player identification
 * catalog with player photos.
 */
export async function downloadOrSharePlayersPpt(
  state: FullAuctionState,
  mode: 'download' | 'share',
  options: PptGenerationOptions = {}
): Promise<{ outcome: 'shared' | 'downloaded' | 'cancelled'; fileName: string }> {
  const { pptx, fileName, title } = await buildPlayersCatalogPpt(state, options);
  const rawOutput = await pptx.write({ outputType: 'blob' });
  const blob =
    rawOutput instanceof Blob
      ? rawOutput
      : new Blob([rawOutput as ArrayBuffer], { type: PPTX_MIME });

  return shareOrDownloadBlob(blob, fileName, title, mode);
}
