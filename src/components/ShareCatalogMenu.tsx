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
  ChevronRight,
  Camera,
} from 'lucide-react';
import { FullAuctionState } from '../types';
import { downloadOrSharePlayersCsv } from '../utils/csvPlayers';

export type PlayerCatalogFormat = 'pdf' | 'ppt' | 'csv';

export interface PlayerCatalogItemMeta {
  format: PlayerCatalogFormat;
  title: string;
  subtitle: string;
  badge: string;
}

export const PLAYER_CATALOG_ITEMS: PlayerCatalogItemMeta[] = [
  {
    format: 'pdf',
    title: 'PDF Catalog',
    subtitle: '20 players/page with photos',
    badge: 'PDF',
  },
  {
    format: 'ppt',
    title: 'PowerPoint PPT',
    subtitle: '1 player/slide with photo',
    badge: 'PPTX',
  },
  {
    format: 'csv',
    title: 'CSV Data Sheet',
    subtitle: 'All data + photo links',
    badge: 'CSV',
  },
];

export function renderCatalogFormatIcon(format: PlayerCatalogFormat): React.ReactNode {
  if (format === 'pdf') return <FileText className="w-4 h-4 text-rose-600" />;
  if (format === 'ppt') return <Presentation className="w-4 h-4 text-amber-600" />;
  return <FileSpreadsheet className="w-4 h-4 text-emerald-600" />;
}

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
  showCatalogItems?: boolean;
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
  showCatalogItems,
}) => {
  const shouldShowCatalogItems = showCatalogItems ?? !onOpenExportModal;
  const [isOpen, setIsOpen] = useState(false);
  const [isFormatsExpanded, setIsFormatsExpanded] = useState(!onCopyLink);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setIsFormatsExpanded(!onCopyLink);
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen, onCopyLink]);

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

  return (
    <div ref={menuRef} className="relative inline-block">
      <button
        type="button"
        id={buttonId}
        onClick={() => setIsOpen((v) => !v)}
        title="Share options"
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
        <div className="absolute right-0 mt-2 w-72 sm:w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white border border-slate-200 shadow-2xl z-50 overflow-hidden animate-in fade-in duration-150">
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

          {shouldShowCatalogItems && (
            <div className="p-2 space-y-2">
              <button
                type="button"
                onClick={() => setIsFormatsExpanded((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200/80 text-left transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Camera className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-['Outfit'] font-bold text-xs text-slate-900 truncate">
                      Player Data with Photos
                    </p>
                    <p className="text-[10px] text-emerald-800 truncate">
                      For Team Owners • {playersCount} players ({photosCount} photos)
                    </p>
                  </div>
                </div>
                {isFormatsExpanded ? (
                  <ChevronDown className="w-4 h-4 text-emerald-700 shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-emerald-700 shrink-0" />
                )}
              </button>

              {isFormatsExpanded && (
                <div className="space-y-1.5 pl-1">
                  {PLAYER_CATALOG_ITEMS.map((item) => (
                    <div
                      key={item.format}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200/80"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                          {renderCatalogFormatIcon(item.format)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-['Outfit'] font-bold text-xs text-slate-900 truncate">
                              {item.title}
                            </span>
                            <span className="text-[9px] font-black px-1 rounded bg-slate-200 text-slate-700">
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
              )}
            </div>
          )}

          {onOpenExportModal && (
            <div className={`p-2 bg-slate-50/70 ${shouldShowCatalogItems ? 'border-t border-slate-100' : ''}`}>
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
