import React, { useState, useEffect, useCallback } from 'react';
import {
  Database,
  Download,
  Upload,
  ShieldCheck,
  Clock,
  RefreshCw,
  HardDrive,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { useAuction, BackupSnapshotInfo } from '../../context/AuctionContext';

interface BackupRestoreCardProps {
  onOpenRestoreModal: () => void;
}

export const BackupRestoreCard: React.FC<BackupRestoreCardProps> = ({
  onOpenRestoreModal,
}) => {
  const {
    state,
    lastBackupAt,
    exportFullBackup,
    listServerSnapshots,
    createServerSnapshot,
    downloadServerSnapshot,
    restoreServerSnapshot,
  } = useAuction();

  const [isExporting, setIsExporting] = useState(false);
  const [isSavingSnapshot, setIsSavingSnapshot] = useState(false);
  const [snapshots, setSnapshots] = useState<BackupSnapshotInfo[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [restoringName, setRestoringName] = useState<string | null>(null);

  const loadSnapshots = useCallback(async () => {
    setLoadingSnapshots(true);
    try {
      const list = await listServerSnapshots();
      setSnapshots(list);
    } finally {
      setLoadingSnapshots(false);
    }
  }, [listServerSnapshots]);

  useEffect(() => {
    void loadSnapshots();
  }, [loadSnapshots]);

  const handleExportFullBackup = async () => {
    setIsExporting(true);
    try {
      await exportFullBackup();
    } finally {
      setIsExporting(false);
    }
  };

  const handleCreateSnapshot = async () => {
    setIsSavingSnapshot(true);
    try {
      const updated = await createServerSnapshot('emergency');
      if (updated) {
        setSnapshots(updated);
      }
    } finally {
      setIsSavingSnapshot(false);
    }
  };

  const handleRestoreSnapshot = async (snap: BackupSnapshotInfo) => {
    const confirmed = window.confirm(
      `Restore server snapshot "${snap.name}"?\n\n` +
        `This contains ${snap.playersCount} players, ${snap.teamsCount} teams, and ${snap.transactionsCount} transactions.\n\n` +
        `A pre-restore safety snapshot of your current data will be saved automatically first.`
    );
    if (!confirmed) return;

    setRestoringName(snap.name);
    try {
      const ok = await restoreServerSnapshot(snap.name);
      if (ok) {
        await loadSnapshots();
      }
    } finally {
      setRestoringName(null);
    }
  };

  const playersCount = state?.players?.length || 0;
  const teamsCount = state?.teams?.length || 0;
  const soldCount = state?.players?.filter((p) => p.status === 'SOLD').length || 0;
  const transactionsCount = state?.transactions?.length || 0;
  const photosCount =
    state?.players?.filter(
      (p) =>
        (typeof p.photo === 'string' && p.photo.length > 0) ||
        (typeof p.photoUrl === 'string' && p.photoUrl.length > 0)
    ).length || 0;

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                DISASTER RECOVERY
              </span>
              {lastBackupAt ? (
                <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-emerald-600" />
                  Last backup: {new Date(lastBackupAt).toLocaleString()}
                </span>
              ) : (
                <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  No backup downloaded yet
                </span>
              )}
            </div>
            <h3 className="font-['Outfit'] font-black text-lg text-slate-900 mt-1">
              Emergency Backup & Restore
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Export a complete snapshot of the entire auction (players, photos, teams, rules, bids & sales)
              and import it anytime if anything goes wrong or the server restarts.
            </p>
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            id="btn-emergency-export-backup"
            type="button"
            onClick={handleExportFullBackup}
            disabled={isExporting}
            className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-['Outfit'] font-black text-xs shadow-sm flex items-center gap-2 transition-all active:scale-95"
          >
            {isExporting ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>{isExporting ? 'Exporting...' : 'Export Full Backup (.json)'}</span>
          </button>

          <button
            id="btn-emergency-import-restore"
            type="button"
            onClick={onOpenRestoreModal}
            className="px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-['Outfit'] font-black text-xs shadow-sm flex items-center gap-2 transition-all active:scale-95"
          >
            <Upload className="w-4 h-4" />
            <span>Import / Restore Backup</span>
          </button>
        </div>
      </div>

      {/* What's Included Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
            Franchises
          </span>
          <span className="font-mono font-black text-base text-slate-900">{teamsCount}</span>
        </div>
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
            Total Players
          </span>
          <span className="font-mono font-black text-base text-slate-900">{playersCount}</span>
        </div>
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
            Player Photos
          </span>
          <span className="font-mono font-black text-base text-indigo-700">{photosCount}</span>
        </div>
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
            Sold Players
          </span>
          <span className="font-mono font-black text-base text-emerald-700">{soldCount}</span>
        </div>
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 col-span-2 sm:col-span-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
            Transactions
          </span>
          <span className="font-mono font-black text-base text-sky-700">{transactionsCount}</span>
        </div>
      </div>

      {/* Server Snapshots Quick Recovery */}
      <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-slate-600" />
            <span className="font-['Outfit'] font-bold text-xs text-slate-800 uppercase tracking-wider">
              Server Recovery Snapshots ({snapshots.length})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadSnapshots}
              disabled={loadingSnapshots}
              className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-[11px] flex items-center gap-1 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loadingSnapshots ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              id="btn-save-server-snapshot"
              type="button"
              onClick={handleCreateSnapshot}
              disabled={isSavingSnapshot}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-['Outfit'] font-bold text-[11px] flex items-center gap-1.5 transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>{isSavingSnapshot ? 'Saving...' : 'Save Server Snapshot Now'}</span>
            </button>
          </div>
        </div>

        {snapshots.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            No server snapshots yet. Click <strong>Save Server Snapshot Now</strong> before major
            auction milestones, and download a <strong>.json</strong> file to your device for
            guaranteed offline safety.
          </p>
        ) : (
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {snapshots.slice(0, 6).map((snap) => (
              <div
                key={snap.name}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-slate-200 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono font-bold text-slate-800 truncate">{snap.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {snap.tournamentName} • {snap.playersCount} players • {snap.teamsCount} teams •{' '}
                    {snap.soldCount} sold • {(snap.sizeBytes / 1024).toFixed(1)} KB
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void downloadServerSnapshot(snap.name)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[11px] flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRestoreSnapshot(snap)}
                    disabled={restoringName === snap.name}
                    className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold text-[11px] flex items-center gap-1 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{restoringName === snap.name ? 'Restoring...' : 'Restore'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
