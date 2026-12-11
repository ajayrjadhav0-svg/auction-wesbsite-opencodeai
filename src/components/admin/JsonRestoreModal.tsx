import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  X,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  Download,
  Users,
  Trophy,
  History,
  Image as ImageIcon,
} from 'lucide-react';

interface JsonRestoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRestore: (data: any) => Promise<boolean>;
  onExportCurrentBackup?: () => Promise<boolean>;
}

interface ParsedBackupPreview {
  raw: any;
  tournamentName: string;
  exportedAt?: string;
  teamsCount: number;
  playersCount: number;
  soldCount: number;
  availableCount: number;
  unsoldCount: number;
  transactionsCount: number;
  photosCount: number;
}

function parseBackupPreview(rawText: string): ParsedBackupPreview {
  const parsed = JSON.parse(rawText);
  const data =
    parsed?.data && Array.isArray(parsed.data.players)
      ? parsed.data
      : parsed?.state && Array.isArray(parsed.state.players)
      ? parsed.state
      : parsed;

  if (!data || !Array.isArray(data.players) || !Array.isArray(data.teams)) {
    throw new Error('Missing "players" or "teams" array. Please select a valid auction backup JSON file.');
  }

  const players: any[] = data.players;
  const teams: any[] = data.teams;
  const transactions: any[] = Array.isArray(data.transactions) ? data.transactions : [];
  const meta = parsed?._backupMeta || data?._backupMeta;

  const photosCount = players.filter(
    (p) =>
      (typeof p.photo === 'string' && p.photo.startsWith('data:image/')) ||
      (typeof p.photoUrl === 'string' && p.photoUrl.startsWith('data:image/'))
  ).length;

  return {
    raw: parsed,
    tournamentName: meta?.tournamentName || data?.settings?.tournamentName || 'Cricket League Auction',
    exportedAt: meta?.exportedAt,
    teamsCount: teams.length,
    playersCount: players.length,
    soldCount: players.filter((p) => p.status === 'SOLD').length,
    availableCount: players.filter((p) => p.status === 'AVAILABLE').length,
    unsoldCount: players.filter((p) => p.status === 'UNSOLD').length,
    transactionsCount: transactions.length,
    photosCount,
  };
}

export const JsonRestoreModal: React.FC<JsonRestoreModalProps> = ({
  isOpen,
  onClose,
  onRestore,
  onExportCurrentBackup,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ParsedBackupPreview | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isExportingFirst, setIsExportingFirst] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setFile(null);
      setPreview(null);
      setErrorMsg('');
      setIsRestoring(false);
      setIsDragging(false);
    }
  }, [isOpen]);

  const loadSelectedFile = async (f: File | null) => {
    setFile(f);
    setPreview(null);
    setErrorMsg('');
    if (!f) return;

    try {
      const text = await f.text();
      const info = parseBackupPreview(text);
      setPreview(info);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid JSON backup file.');
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    void loadSelectedFile(f);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0] || null;
    if (f) {
      void loadSelectedFile(f);
    }
  };

  const handleExportBeforeRestore = async () => {
    if (!onExportCurrentBackup) return;
    setIsExportingFirst(true);
    try {
      await onExportCurrentBackup();
    } finally {
      setIsExportingFirst(false);
    }
  };

  const handleRestore = async () => {
    if (!preview) return;
    setErrorMsg('');
    setIsRestoring(true);
    try {
      const ok = await onRestore(preview.raw);
      if (ok) {
        onClose();
        setFile(null);
        setPreview(null);
      } else {
        setErrorMsg('Restore did not complete. Please verify your admin session and try again.');
      }
    } catch (err: any) {
      setErrorMsg('Failed to restore backup: ' + err.message);
    } finally {
      setIsRestoring(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-indigo-400">
                EMERGENCY RECOVERY
              </span>
              <h3 className="font-['Outfit'] font-black text-lg text-white">
                Import & Restore Backup
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {/* Warning + Safety Export */}
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm space-y-2.5">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span className="text-xs leading-relaxed">
                Restoring replaces <strong>all current auction data</strong> (players, photos, teams,
                rules, bids, and transactions) with the selected backup. A safety snapshot is also saved
                automatically before restoring.
              </span>
            </div>
            {onExportCurrentBackup && (
              <button
                type="button"
                onClick={handleExportBeforeRestore}
                disabled={isExportingFirst}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-amber-100/70 border border-amber-300 text-amber-900 font-bold text-[11px] transition-colors disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExportingFirst ? 'Saving Current Backup...' : 'Download Current Data First'}</span>
              </button>
            )}
          </div>

          {/* File picker */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
              Select Backup File (.json)
            </label>
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`cursor-pointer flex flex-col items-center justify-center space-y-2 p-6 rounded-2xl border-2 border-dashed text-center transition-colors ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-50/70'
                  : preview
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : 'border-slate-300 hover:border-indigo-400 bg-slate-50'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  preview ? 'bg-emerald-100 text-emerald-700' : 'bg-indigo-50 text-indigo-600'
                }`}
              >
                {preview ? <CheckCircle2 className="w-5 h-5" /> : <Upload className="w-5 h-5" />}
              </div>
              <span className="font-bold text-xs text-slate-800">
                {file ? file.name : 'Click or drag & drop backup .json file here'}
              </span>
              <span className="text-[11px] text-slate-500">
                {file
                  ? `${(file.size / 1024).toFixed(1)} KB`
                  : 'Supports exported auction backup files (.json)'}
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileSelect}
                className="hidden"
              />
            </div>
          </div>

          {/* Parsed Backup Preview */}
          {preview && (
            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="font-['Outfit'] font-black text-sm text-emerald-950 truncate">
                    {preview.tournamentName}
                  </span>
                </div>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0">
                  Verified Backup
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-white border border-emerald-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Teams</span>
                  <span className="font-mono font-black text-slate-900">{preview.teamsCount}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-emerald-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                    <Users className="w-3 h-3" /> Players
                  </span>
                  <span className="font-mono font-black text-slate-900">
                    {preview.playersCount}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-emerald-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                    <ImageIcon className="w-3 h-3" /> Photos
                  </span>
                  <span className="font-mono font-black text-slate-900">{preview.photosCount}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-emerald-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                    <History className="w-3 h-3" /> Sales
                  </span>
                  <span className="font-mono font-black text-slate-900">
                    {preview.transactionsCount}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-800 font-medium">
                <span>
                  Pool: {preview.soldCount} Sold • {preview.availableCount} Available •{' '}
                  {preview.unsoldCount} Unsold
                </span>
                {preview.exportedAt && (
                  <span>
                    Saved: {new Date(preview.exportedAt).toLocaleString()}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Error */}
          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Actions */}
          <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isRestoring}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 transition-colors disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleRestore}
              disabled={isRestoring || !preview}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-['Outfit'] font-bold text-xs shadow-md flex items-center gap-2 transition-all"
            >
              {isRestoring ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Restoring...</span>
                </>
              ) : (
                <span>Restore Complete Auction</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
