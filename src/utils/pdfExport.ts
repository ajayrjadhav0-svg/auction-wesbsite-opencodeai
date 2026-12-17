import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { FullAuctionState, Team } from '../types';
import { formatPoints, formatTransactionTime } from './formatters';
import {
  resolvePlayerPhotosAsJpegMap,
  safeExportSlug,
  shareOrDownloadBlob,
} from './playerPhotoLoader';

export type PdfReportType =
  | 'team_squads'
  | 'single_team'
  | 'auction_history'
  | 'players_list'
  | 'players_with_photos'
  | 'full_report';

export interface PdfGenerationOptions {
  type: PdfReportType;
  teamId?: string;
  fileNamePrefix?: string;
  photoMap?: Map<number, string>;
}

function getCursorY(doc: jsPDF, fallback: number): number {
  const last = (doc as any).lastAutoTable?.finalY;
  return typeof last === 'number' ? last : fallback;
}

const safeFileSlug = safeExportSlug;

function addDocumentHeader(
  doc: jsPDF,
  tournamentName: string,
  subtitle: string,
  metaLine: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top dark banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 28, 'F');

  // Accent bar
  doc.setFillColor(79, 70, 229); // indigo-600
  doc.rect(0, 28, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text((tournamentName || 'CRICKET LEAGUE AUCTION').toUpperCase(), 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(199, 210, 254); // indigo-200
  doc.text(subtitle, 14, 19);

  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text(metaLine, pageWidth - 14, 19, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  return 36;
}

function addSummaryStrip(
  doc: jsPDF,
  startY: number,
  items: Array<{ label: string; value: string }>
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const usable = pageWidth - margin * 2;
  const gap = 3;
  const boxW = (usable - gap * (items.length - 1)) / items.length;

  items.forEach((item, idx) => {
    const x = margin + idx * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, startY, boxW, 14, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(item.label.toUpperCase(), x + 3, startY + 5);

    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(item.value, x + 3, startY + 11.2);
  });

  return startY + 20;
}

function addPageFooters(doc: jsPDF, tournamentName: string) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const label = (tournamentName || 'Cricket League Auction').toUpperCase();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, pageHeight - 12, pageWidth - 14, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${label} • Official Auction Report`, 14, pageHeight - 7);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 14, pageHeight - 7, { align: 'right' });
  }
}

function renderTeamOverviewTable(doc: jsPDF, startY: number, state: FullAuctionState): number {
  const maxSquad = state.settings?.maxSquadSize || 15;
  autoTable(doc, {
    startY,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [['#', 'Team Name', 'Code', 'Squad', 'Spent (pts)', 'Remaining (pts)', 'Extra Fee', 'Status']],
    body: state.teams.map((t, idx) => [
      String(idx + 1),
      t.name,
      t.shortCode,
      `${t.totalPlayers}/${maxSquad}`,
      formatPoints(t.totalPointsSpent),
      formatPoints(t.pointsRemaining),
      t.committeeCash > 0 ? `Rs.${t.committeeCash.toLocaleString('en-IN')}` : 'Rs.0',
      t.status,
    ]),
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8, textColor: [15, 23, 42] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      2: { halign: 'center', cellWidth: 14 },
      3: { halign: 'center', cellWidth: 16 },
      4: { halign: 'right', cellWidth: 24 },
      5: { halign: 'right', cellWidth: 26 },
      6: { halign: 'right', cellWidth: 22 },
      7: { halign: 'center', cellWidth: 18 },
    },
  });
  return getCursorY(doc, startY) + 8;
}

function renderTeamSquadSection(
  doc: jsPDF,
  startY: number,
  team: Team,
  state: FullAuctionState
): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  const maxSquad = state.settings?.maxSquadSize || 15;
  const squad = state.players.filter((p) => p.soldToTeamId === team.id);

  let y = startY;
  if (y > pageHeight - 48) {
    doc.addPage();
    y = 16;
  }

  // Team header bar
  doc.setFillColor(238, 242, 255); // indigo-50
  doc.setDrawColor(199, 210, 254);
  doc.roundedRect(14, y, pageWidth - 28, 11, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 27, 75);
  doc.text(`${team.name} (${team.shortCode})`, 18, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(55, 65, 81);
  doc.text(
    `Players: ${squad.length}/${maxSquad}   |   Spent: ${formatPoints(team.totalPointsSpent)} pts   |   Remaining: ${formatPoints(team.pointsRemaining)} pts`,
    pageWidth - 18,
    y + 7,
    { align: 'right' }
  );

  y += 13;

  if (squad.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No players purchased yet.', 18, y + 5);
    return y + 12;
  }

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [['Slot', 'Code', 'Player Name', 'Role', 'Village', 'Sold Price (pts)']],
    body: squad.map((p, idx) => [
      `#${idx + 1}`,
      p.code,
      p.name,
      p.role,
      p.village || '-',
      formatPoints(p.soldPrice || 0),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8, textColor: [15, 23, 42] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 12 },
      1: { halign: 'center', cellWidth: 16 },
      3: { cellWidth: 28 },
      4: { cellWidth: 28 },
      5: { halign: 'right', cellWidth: 28, fontStyle: 'bold' },
    },
  });

  return getCursorY(doc, y) + 7;
}

function renderAuctionHistoryTable(doc: jsPDF, startY: number, state: FullAuctionState): number {
  const txs = state.transactions || [];
  if (txs.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No auction sales recorded yet.', 14, startY + 6);
    return startY + 14;
  }

  autoTable(doc, {
    startY,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [['#', 'Time', 'Code', 'Player Name', 'Role', 'Purchased By Team', 'Price (pts)', 'Fee']],
    body: txs.map((tx, idx) => [
      String(tx.auctionOrder || idx + 1),
      formatTransactionTime(tx.timestamp) || '-',
      `P${String(tx.playerId).padStart(3, '0')}`,
      tx.playerName,
      tx.role,
      tx.teamName,
      formatPoints(tx.soldPrice),
      tx.committeeCharge > 0 ? `Rs.${tx.committeeCharge}` : '-',
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.8, textColor: [15, 23, 42] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 22 },
      2: { halign: 'center', cellWidth: 14 },
      4: { cellWidth: 24 },
      6: { halign: 'right', cellWidth: 22, fontStyle: 'bold' },
      7: { halign: 'right', cellWidth: 16 },
    },
  });

  return getCursorY(doc, startY) + 8;
}

function renderPlayersListTable(doc: jsPDF, startY: number, state: FullAuctionState): number {
  const teamById = new Map(state.teams.map((t) => [t.id, t.name]));
  const players = state.players || [];

  if (players.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No players registered yet.', 14, startY + 6);
    return startY + 14;
  }

  autoTable(doc, {
    startY,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [['Sr', 'Code', 'Player Name', 'Role', 'Village', 'Status', 'Team', 'Price (pts)']],
    body: players.map((p, idx) => [
      String(p.srNo || idx + 1),
      p.code,
      p.name,
      p.role,
      p.village || '-',
      p.status,
      p.soldToTeamId ? teamById.get(p.soldToTeamId) || '-' : '-',
      p.status === 'SOLD' ? formatPoints(p.soldPrice || 0) : '-',
    ]),
    theme: 'striped',
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 7.8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.6, textColor: [15, 23, 42] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'center', cellWidth: 14 },
      3: { cellWidth: 24 },
      4: { cellWidth: 24 },
      5: { halign: 'center', cellWidth: 20 },
      7: { halign: 'right', cellWidth: 20, fontStyle: 'bold' },
    },
  });

  return getCursorY(doc, startY) + 8;
}

function renderPlayersWithPhotosCatalog(
  doc: jsPDF,
  startY: number,
  state: FullAuctionState,
  photoMap: Map<number, string>,
  tournamentName: string
): number {
  const teamById = new Map(state.teams.map((t) => [t.id, t]));
  const sorted = [...(state.players || [])].sort((a, b) => (a.srNo || a.id) - (b.srNo || b.id));

  if (sorted.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No players registered yet.', 14, startY + 6);
    return startY + 14;
  }

  const PLAYERS_PER_PAGE = 20; // 2 columns x 10 rows
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;
  const gapX = 4;
  const cardW = (pageWidth - marginX * 2 - gapX) / 2; // 93mm on A4
  const bottomLimit = pageHeight - 14;

  let lastCursorY = startY;

  for (let pageStart = 0; pageStart < sorted.length; pageStart += PLAYERS_PER_PAGE) {
    const isFirstPage = pageStart === 0;
    let pageTopY = startY;
    if (!isFirstPage) {
      doc.addPage();
      doc.setFillColor(15, 23, 42);
      doc.rect(0, 0, pageWidth, 12, 'F');
      doc.setFillColor(79, 70, 229);
      doc.rect(0, 12, pageWidth, 1, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      doc.text(`${(tournamentName || 'CRICKET AUCTION').toUpperCase()}  •  PLAYER IDENTIFICATION`, 10, 8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(199, 210, 254);
      const endNum = Math.min(pageStart + PLAYERS_PER_PAGE, sorted.length);
      doc.text(`Players ${pageStart + 1}–${endNum} of ${sorted.length}`, pageWidth - 10, 8, { align: 'right' });
      pageTopY = 16;
    }

    const pageSlice = sorted.slice(pageStart, pageStart + PLAYERS_PER_PAGE);
    const gapY = 2;
    const rowsOnPage = 10;
    const availableH = bottomLimit - pageTopY;
    const cardH = Math.min(24.2, (availableH - gapY * (rowsOnPage - 1)) / rowsOnPage);
    const photoSize = Math.max(15.5, cardH - 3.6);

    pageSlice.forEach((p, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = marginX + col * (cardW + gapX);
      const y = pageTopY + row * (cardH + gapY);

      // Card frame
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, y, cardW, cardH, 2, 2, 'FD');

      // Square Photo on left
      const photoX = x + 1.8;
      const photoY = y + (cardH - photoSize) / 2;
      const jpeg = photoMap.get(p.id);
      if (jpeg) {
        try {
          doc.addImage(jpeg, 'JPEG', photoX, photoY, photoSize, photoSize);
        } catch {
          doc.setFillColor(238, 242, 255);
          doc.roundedRect(photoX, photoY, photoSize, photoSize, 1.5, 1.5, 'F');
        }
      } else {
        doc.setFillColor(238, 242, 255);
        doc.setDrawColor(199, 210, 254);
        doc.roundedRect(photoX, photoY, photoSize, photoSize, 1.5, 1.5, 'FD');
        const initial = (p.name || 'P').trim().charAt(0).toUpperCase();
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(79, 70, 229);
        doc.text(initial, photoX + photoSize / 2, photoY + photoSize / 2 + 1.5, { align: 'center' });
      }

      // Details column
      const tx = photoX + photoSize + 2.8;
      const textMaxW = x + cardW - tx - 2;
      const sr = p.srNo || pageStart + idx + 1;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(79, 70, 229);
      doc.text(`#${sr}  •  ${p.code}`, tx, y + 4.8);

      const statusColor: [number, number, number] =
        p.status === 'SOLD'
          ? [5, 150, 105]
          : p.status === 'UNSOLD'
          ? [217, 119, 6]
          : [71, 85, 105];
      doc.setFontSize(6.2);
      doc.setTextColor(...statusColor);
      doc.text(p.status, x + cardW - 2, y + 4.8, { align: 'right' });

      // Player Name (1 crisp line)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(15, 23, 42);
      const nameLine = doc.splitTextToSize((p.name || '').toUpperCase(), textMaxW)[0] || '';
      doc.text(nameLine, tx, y + 9.4);

      // Role + Village
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(51, 65, 85);
      const metaText = p.village ? `${p.role}  •  ${p.village}` : p.role;
      const metaLine = doc.splitTextToSize(metaText, textMaxW)[0] || '';
      doc.text(metaLine, tx, y + 13.7);

      // Base / Sold Price + Team
      const basePts = p.basePrice ?? state.settings?.defaultReservePrice ?? 0;
      const team = p.soldToTeamId ? teamById.get(p.soldToTeamId) : undefined;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      if (p.status === 'SOLD' && team) {
        doc.setTextColor(5, 150, 105);
        const soldLine =
          doc.splitTextToSize(
            `Sold: ${team.shortCode || team.name} (${formatPoints(p.soldPrice || 0)} pts)`,
            textMaxW
          )[0] || '';
        doc.text(soldLine, tx, y + cardH - 2.4);
      } else {
        doc.setTextColor(100, 116, 139);
        doc.text(`Base: ${formatPoints(basePts)} pts`, tx, y + cardH - 2.4);
      }

      lastCursorY = y + cardH;
    });
  }

  return lastCursorY;
}

export function buildAuctionPdf(
  state: FullAuctionState,
  options: PdfGenerationOptions
): { doc: jsPDF; fileName: string; title: string } {
  const { type, teamId, fileNamePrefix } = options;
  const tournamentName = state.settings?.tournamentName || 'Cricket League Auction';
  const slug = safeFileSlug(fileNamePrefix || tournamentName);
  const dateStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const players = state.players || [];
  const teams = state.teams || [];
  const transactions = state.transactions || [];
  const soldCount = players.filter((p) => p.status === 'SOLD').length;
  const availableCount = players.filter((p) => p.status === 'AVAILABLE').length;
  const unsoldCount = players.filter((p) => p.status === 'UNSOLD').length;
  const totalSpent = state.summary?.totalAuctionPointsSpent || 0;

  let fileName = `${slug}_report.pdf`;
  let title = `${tournamentName} - Auction Report`;

  if (type === 'single_team') {
    const team = teams.find((t) => t.id === teamId) || teams[0];
    if (team) {
      const teamSlug = safeFileSlug(team.name);
      fileName = `${slug}_${teamSlug}_squad.pdf`;
      title = `${tournamentName} - ${team.name} Squad`;
      const y0 = addDocumentHeader(doc, tournamentName, `TEAM SQUAD SHEET • ${team.name}`, dateStr);
      const y1 = addSummaryStrip(doc, y0, [
        { label: 'Team Code', value: team.shortCode },
        { label: 'Squad Filled', value: `${team.totalPlayers} / ${state.settings?.maxSquadSize || 15}` },
        { label: 'Points Spent', value: `${formatPoints(team.totalPointsSpent)} pts` },
        { label: 'Remaining', value: `${formatPoints(team.pointsRemaining)} pts` },
      ]);
      renderTeamSquadSection(doc, y1, team, state);
    }
  } else if (type === 'team_squads') {
    fileName = `${slug}_team_squads.pdf`;
    title = `${tournamentName} - Team Squads`;
    let y = addDocumentHeader(doc, tournamentName, 'OFFICIAL TEAM SQUADS & PURSE REPORT', dateStr);
    y = addSummaryStrip(doc, y, [
      { label: 'Total Teams', value: String(teams.length) },
      { label: 'Players Sold', value: `${soldCount} / ${players.length}` },
      { label: 'Total Spent', value: `${formatPoints(totalSpent)} pts` },
      { label: 'Squad Limit', value: `${state.settings?.maxSquadSize || 15} Players` },
    ]);
    y = renderTeamOverviewTable(doc, y, state);
    teams.forEach((team) => {
      y = renderTeamSquadSection(doc, y, team, state);
    });
  } else if (type === 'auction_history') {
    fileName = `${slug}_auction_history.pdf`;
    title = `${tournamentName} - Auction History`;
    let y = addDocumentHeader(doc, tournamentName, 'OFFICIAL AUCTION HAMMER LEDGER', dateStr);
    y = addSummaryStrip(doc, y, [
      { label: 'Total Sales', value: String(transactions.length) },
      { label: 'Players Sold', value: String(soldCount) },
      { label: 'Total Spent', value: `${formatPoints(totalSpent)} pts` },
      { label: 'Penalty Cash', value: `Rs.${(state.summary?.totalCommitteeCash || 0).toLocaleString('en-IN')}` },
    ]);
    renderAuctionHistoryTable(doc, y, state);
  } else if (type === 'players_with_photos') {
    const photoMap = options.photoMap || new Map<number, string>();
    fileName = `${slug}_players_with_photos_catalog.pdf`;
    title = `${tournamentName} - Player Identification Catalog (with Photos)`;
    let y = addDocumentHeader(
      doc,
      tournamentName,
      'PLAYER IDENTIFICATION CATALOG (WITH PHOTOS)',
      dateStr
    );
    y = addSummaryStrip(doc, y, [
      { label: 'Total Players', value: String(players.length) },
      { label: 'Photos Included', value: String(photoMap.size) },
      { label: 'Available', value: String(availableCount) },
      { label: 'Sold', value: String(soldCount) },
    ]);
    renderPlayersWithPhotosCatalog(doc, y, state, photoMap, tournamentName);
  } else if (type === 'players_list') {
    fileName = `${slug}_players_list.pdf`;
    title = `${tournamentName} - Player Pool List`;
    let y = addDocumentHeader(doc, tournamentName, 'COMPLETE REGISTERED PLAYER ROSTER', dateStr);
    y = addSummaryStrip(doc, y, [
      { label: 'Total Players', value: String(players.length) },
      { label: 'Sold', value: String(soldCount) },
      { label: 'Available', value: String(availableCount) },
      { label: 'Unsold', value: String(unsoldCount) },
    ]);
    renderPlayersListTable(doc, y, state);
  } else {
    // full_report
    fileName = `${slug}_complete_auction_report.pdf`;
    title = `${tournamentName} - Complete Auction Report`;
    let y = addDocumentHeader(doc, tournamentName, 'COMPLETE OFFICIAL AUCTION REPORT', dateStr);
    y = addSummaryStrip(doc, y, [
      { label: 'Teams', value: String(teams.length) },
      { label: 'Players Sold', value: `${soldCount} / ${players.length}` },
      { label: 'Points Spent', value: `${formatPoints(totalSpent)} pts` },
      { label: 'Sales Logged', value: String(transactions.length) },
    ]);
    y = renderTeamOverviewTable(doc, y, state);
    teams.forEach((team) => {
      y = renderTeamSquadSection(doc, y, team, state);
    });

    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('AUCTION HAMMER HISTORY LEDGER', 14, 16);
    renderAuctionHistoryTable(doc, 21, state);

    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(`COMPLETE PLAYER LIST (${players.length} PLAYERS)`, 14, 16);
    renderPlayersListTable(doc, 21, state);
  }

  addPageFooters(doc, tournamentName);
  return { doc, fileName, title };
}

export async function downloadOrShareAuctionPdf(
  state: FullAuctionState,
  options: PdfGenerationOptions,
  mode: 'download' | 'share'
): Promise<{ outcome: 'shared' | 'downloaded' | 'cancelled'; fileName: string }> {
  const resolvedOptions: PdfGenerationOptions =
    options.type === 'players_with_photos' && !options.photoMap
      ? {
          ...options,
          photoMap: await resolvePlayerPhotosAsJpegMap(state.players || [], {
            size: 220,
            quality: 0.8,
          }),
        }
      : options;

  const { doc, fileName, title } = buildAuctionPdf(state, resolvedOptions);
  const blob = doc.output('blob');
  return shareOrDownloadBlob(blob, fileName, title, mode);
}
