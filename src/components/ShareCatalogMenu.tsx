import React, { useState, useRef, useEffect } from 'react';
import {
  Share2,
  FileText,
  Presentation,
  FileSpreadsheet,
  Download,
  Copy,
  Check,
  Printer,
  ChevronDown,
} from 'lucide-react';
import { FullAuctionState } from '../types';
import { downloadOrSharePlayersCsv } from '../utils/csvPlayers';

export type PlayerCatalogFormat = 'pdf' | 'ppt' | 'csv';

/**
 * Shared exporter/sharer for all-player data with photos in PDF, PPT, or CSV.
 */
export async function runPlayerCatalogExport(
  state: FullAuctionState,
  format: PlayerCatalogFormat,
  mode: 'download' | 'share',
  showNotification: (type: 'success' | 'error' | 'warning', message: string) => void
): Promise<void> {
  if (!state || (state.players?.length || 0) === 0) {
    showNotification('warning', 'No players registered yet to export.');
    return;
  }

  let res: { outcome: 'shared' | 'downloaded' | 'cancelled'; fileName: string };
  if (format === 'pdf') {
    const { downloadOrShareAuctionPdf } = await import('../utils/pdfExport');
    res = await downloadOrShareAuctionPdf(state, { type: 'players_with_photos' }, mode);
  } else if (format === 'ppt') {
    const { downloadOrSharePlayersPpt } = await import('../utils/pptExport');
    res = await downloadOrSharePlayersPpt(state, mode);
  } else {
    res = await downloadOrSharePlayersCsv(state, mode, { includePhotos: true });
  }

  if (res.outcome === 'shared') {
    showNotification('success', `Shared ${res.fileName} (with photos)!`);
  } else if (res.outcome === 'downloaded') {
    showNotification(
      'success',
      mode === 'share'
        ? `Saved ${res.fileName} — attach it directly in WhatsApp, Email, or Drive!`
        : `Downloaded ${res.fileName}!`
    );
  }
}

interface ShareCatalogMenuProps {
  state: FullAuctionState;
  showNotification: (type: 'success' | 'error' | 'warning', message: string) => void;
  buttonId?: string;
  label?: string;
  compactIconOnly?: boolean;
  buttonClassName?: string;
  onCopyLink?: () => void;
  copiedLink?: boolean;
  onOpenExportModal?: () => void;
}

export const ShareCatalogMenu: React.FC<ShareCatalogMenuProps> = ({
  state,
  showNotification,
  buttonId,
  label = 'Share',
  compactIconOnly = false,
  buttonClassName,
  onCopyLink,
  copiedLink = false,
  onOpenExportModal,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  const handleTrigger = async (format: PlayerCatalogFormat, mode: 'download' | 'share') => {
    const key = `${format}_${mode}`;
    setBusyKey(key);
    try {
      await runPlayerCatalogExport(state, format, mode, showNotification);
      setIsOpen(false);
    } catch (err: any) {
      showNotification('error', `Export failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setBusyKey(null);
    }
  };

  const playersCount = state?.players?.length || 0;
  const photosCount = (state?.players || []).filter((p) =>
    Boolean((p.photoUrl || p.photo || '').trim())
  ).length;

  const items: Array<{
    format: PlayerCatalogFormat;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    badge: string;
  }> = [
    {
      format: 'pdf',
      title: 'Player Catalog PDF',
      subtitle: 'Visual cards with photos',
      icon: <FileText className="w-4 h-4 text-rose-600" />,
      badge: 'PDF',
    },
    {
      format: 'ppt',
      title: 'Player Slides PPT',
      subtitle: 'PowerPoint deck with photos',
      icon: <Presentation className="w-4 h-4 text-amber-600" />,
      badge: 'PPTX',
    },
    {
      format: 'csv',
      title: 'Player Data CSV',
      subtitle: 'Spreadsheet with photo links',
      icon: <FileSpreadsheet className="w-4 h-4 text-emerald-600" />,
      badge: 'CSV',
    },
  ];

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        id={buttonId}
        onClick={() => setIsOpen((v) => !v)}
        title="Share spectator link or export Player Data with Photos (PDF, PPT, CSV)"
        className={
          buttonClassName ||
          'flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition-colors'
        }
      >
        {copiedLink ? (
          <Check className="w-3.5 h-3.5 text-emerald-600" />
        ) : (
          <Share2 className="w-3.5 h-3.5" />
        )}
        {!compactIconOnly && (
          <>
            <span>{copiedLink ? 'Copied' : label}</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white border border-slate-200 shadow-2xl z-50 overflow-hidden animate-in fade-in duration-150">
          {onCopyLink && (
            <div className="p-2 border-b border-slate-100">
              <button
                type="button"
                onClick={() => {
                  onCopyLink();
                  setIsOpen(false);
                }}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-slate-50 text-left transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </div>
                  <div>
                    <p className="font-['Outfit'] font-bold text-xs text-slate-900">
                      {copiedLink ? 'Viewer Link Copied!' : 'Copy Spectator Link'}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Share live read-only auction view
                    </p>
                  </div>
                </div>
              </button>
            </div>
          )}

          <div className="p-2.5 space-y-2">
            <div className="px-1.5">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                Share Player Data + Photos (Team Owners)
              </p>
              <p className="text-[10px] text-slate-500">
                {playersCount} players ({photosCount} with photos)
              </p>
            </div>

            {items.map((item) => (
              <div
                key={item.format}
                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200/80"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                    {item.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-['Outfit'] font-bold text-xs text-slate-900 truncate">
                        {item.title}
                      </span>
                      <span className="text-[9px] font-black px-1 py-0.2 rounded bg-slate-200 text-slate-700">
                        {item.badge}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 truncate">{item.subtitle}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busyKey !== null || playersCount === 0}
                    onClick={() => void handleTrigger(item.format, 'download')}
                    title={`Download ${item.badge}`}
                    className="p-1.5 rounded-lg bg-white hover:bg-slate-200 border border-slate-200 text-slate-700 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null || playersCount === 0}
                    onClick={() => void handleTrigger(item.format, 'share')}
                    className="px-2 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold flex items-center gap-1 disabled:opacity-50"
                  >
                    <Share2 className="w-3 h-3" />
                    <span>{busyKey?.startsWith(item.format) ? '...' : 'Share'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {onOpenExportModal && (
            <div className="p-2 border-t border-slate-100 bg-slate-50/70">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onOpenExportModal();
                }}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold transition-colors"
              >
                <Printer className="w-3.5 h-3.5 text-indigo-600" />
                <span>All Export &amp; Print Options</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
