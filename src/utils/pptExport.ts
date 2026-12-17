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
    size: 240,
    quality: 0.82,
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

  // ── Slides 2..N: 6 Players per Slide (3 cols x 2 rows) ───────────────────
  const CARDS_PER_SLIDE = 6;
  const totalSlides = Math.max(1, Math.ceil(players.length / CARDS_PER_SLIDE));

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

  for (let pageIdx = 0; pageIdx < Math.ceil(players.length / CARDS_PER_SLIDE); pageIdx++) {
    const slide = pptx.addSlide();
    slide.background = { color: 'F8FAFC' };

    const startIdx = pageIdx * CARDS_PER_SLIDE;
    const slice = players.slice(startIdx, startIdx + CARDS_PER_SLIDE);
    const endNum = startIdx + slice.length;

    // Header bar
    slide.addShape('rect', {
      x: 0,
      y: 0,
      w: 10,
      h: 0.52,
      fill: { color: '0F172A' },
    });
    slide.addShape('rect', {
      x: 0,
      y: 0.52,
      w: 10,
      h: 0.04,
      fill: { color: '4F46E5' },
    });

    slide.addText(`${tournamentName.toUpperCase()}  •  PLAYER IDENTIFICATION`, {
      x: 0.35,
      y: 0.1,
      w: 6.4,
      h: 0.32,
      fontFace: 'Arial',
      fontSize: 12,
      bold: true,
      color: 'FFFFFF',
    });

    slide.addText(
      `Players ${startIdx + 1}–${endNum} of ${players.length}   |   Slide ${pageIdx + 2}/${totalSlides + 1}`,
      {
        x: 6.7,
        y: 0.1,
        w: 2.95,
        h: 0.32,
        fontFace: 'Arial',
        fontSize: 9.5,
        color: 'C7D2FE',
        align: 'right',
      }
    );

    const marginX = 0.32;
    const gapX = 0.18;
    const gapY = 0.18;
    const cardW = (10 - marginX * 2 - gapX * 2) / 3; // ~3.0"
    const cardH = 2.24;
    const topY = 0.72;

    slice.forEach((p, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const cx = marginX + col * (cardW + gapX);
      const cy = topY + row * (cardH + gapY);
      const sr = p.srNo || startIdx + idx + 1;

      // Card surface
      slide.addShape('roundRect', {
        x: cx,
        y: cy,
        w: cardW,
        h: cardH,
        rectRadius: 0.07,
        fill: { color: 'FFFFFF' },
        line: { color: 'CBD5E1', width: 1 },
      });

      // Photo frame (left)
      const photoX = cx + 0.12;
      const photoY = cy + 0.14;
      const photoSize = 1.18;
      const jpegDataUri = photoMap.get(p.id);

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
          rectRadius: 0.08,
          fill: { color: 'EEF2FF' },
          line: { color: 'C7D2FE', width: 1 },
        });
        slide.addText((p.name || 'P').trim().charAt(0).toUpperCase(), {
          x: photoX,
          y: photoY,
          w: photoSize,
          h: photoSize,
          fontFace: 'Arial',
          fontSize: 28,
          bold: true,
          color: '4F46E5',
          align: 'center',
          valign: 'middle',
        });
      }

      // Details column (right of photo)
      const dx = photoX + photoSize + 0.12;
      const dw = cardW - (dx - cx) - 0.1;

      slide.addText(`#${sr}  •  ${p.code}`, {
        x: dx,
        y: cy + 0.14,
        w: dw,
        h: 0.22,
        fontFace: 'Arial',
        fontSize: 9,
        bold: true,
        color: '4F46E5',
      });

      slide.addText(truncateText((p.name || '').toUpperCase(), 30), {
        x: dx,
        y: cy + 0.36,
        w: dw,
        h: 0.5,
        fontFace: 'Arial',
        fontSize: 12,
        bold: true,
        color: '0F172A',
        valign: 'top',
      });

      slide.addText(p.role || 'All-Rounder', {
        x: dx,
        y: cy + 0.88,
        w: dw,
        h: 0.24,
        fontFace: 'Arial',
        fontSize: 10,
        bold: true,
        color: '334155',
      });

      if (p.village) {
        slide.addText(`Village: ${truncateText(p.village, 20)}`, {
          x: dx,
          y: cy + 1.12,
          w: dw,
          h: 0.24,
          fontFace: 'Arial',
          fontSize: 9,
          color: '64748B',
        });
      }

      // Bottom metadata strip
      const stripY = cy + cardH - 0.44;
      const stripColors = getStatusColors(p.status);
      slide.addShape('rect', {
        x: cx + 0.04,
        y: stripY,
        w: cardW - 0.08,
        h: 0.38,
        fill: { color: stripColors.fill },
      });

      const basePts = p.basePrice ?? state.settings?.defaultReservePrice ?? 0;
      const team = p.soldToTeamId ? teamById.get(p.soldToTeamId) : undefined;
      const footerLeft =
        p.status === 'SOLD' && team
          ? `${team.shortCode || truncateText(team.name, 14)} • ${formatPoints(p.soldPrice || 0)} pts`
          : `Base: ${formatPoints(basePts)} pts`;

      slide.addText(footerLeft, {
        x: cx + 0.14,
        y: stripY + 0.05,
        w: cardW - 1.1,
        h: 0.28,
        fontFace: 'Arial',
        fontSize: 9.5,
        bold: true,
        color: stripColors.text,
        valign: 'middle',
      });

      slide.addText(p.status, {
        x: cx + cardW - 0.96,
        y: stripY + 0.05,
        w: 0.84,
        h: 0.28,
        fontFace: 'Arial',
        fontSize: 8.5,
        bold: true,
        color: stripColors.text,
        align: 'right',
        valign: 'middle',
      });
    });
  }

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
