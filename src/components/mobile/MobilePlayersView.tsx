import React, { useMemo, useState, useEffect } from 'react';
import { Search, Users, Share2, Download } from 'lucide-react';
import { useAuction } from '../../context/AuctionContext';
import { formatPoints, getStatusBadgeStyle } from '../../utils/formatters';
import { downloadOrSharePlayersCsv } from '../../utils/csvPlayers';
import { PlayerAvatar } from '../PlayerAvatar';

const MOBILE_PAGE_SIZE = 40;

/**
 * Mobile player pool. Card list with incremental loading so 300+ players stay smooth.
 */
export const MobilePlayersView: React.FC = () => {
  const { state, showNotification } = useAuction();
  const players = state?.players || [];
  const teams = state?.teams || [];

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [visibleCount, setVisibleCount] = useState(MOBILE_PAGE_SIZE);
  const [busyCsvMode, setBusyCsvMode] = useState<'download' | 'share' | null>(null);

  const handlePlayersCsvWithPhotos = async (mode: 'download' | 'share') => {
    if (!state || players.length === 0) return;
    setBusyCsvMode(mode);
    try {
      const res = await downloadOrSharePlayersCsv(state, mode, { includePhotos: true });
      if (res.outcome === 'shared') {
        showNotification('success', `Shared ${res.fileName} (with photos)`);
      } else if (res.outcome === 'downloaded') {
        showNotification(
          'success',
          mode === 'share'
            ? `Saved ${res.fileName} — attach it in WhatsApp or Email`
            : `Downloaded ${res.fileName}`
        );
      }
    } catch (err: any) {
      showNotification('error', err?.message || 'Failed to export CSV');
    } finally {
      setBusyCsvMode(null);
    }
  };

  useEffect(() => {
    setVisibleCount(MOBILE_PAGE_SIZE);
  }, [search, statusFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.code || '').toLowerCase().includes(q) ||
        (p.village || '').toLowerCase().includes(q)
      );
    });
  }, [players, search, statusFilter]);

  const visiblePlayers = filtered.slice(0, visibleCount);

  const statusFilters = [
    { value: 'ALL', label: 'All' },
    { value: 'AVAILABLE', label: 'Available' },
    { value: 'SOLD', label: 'Sold' },
    { value: 'UNSOLD', label: 'Unsold' },
  ];

  return (
    <div className="space-y-3">
      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, code or village…"
          className="w-full bg-white border border-slate-200 rounded-2xl pl-10 pr-4 py-3 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 min-h-[48px]"
        />
      </div>

      {/* Status chips */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
        {statusFilters.map((f) => (
          <button
            key={f.value}
            onClick={() => setStatusFilter(f.value)}
            className={`shrink-0 px-4 py-2 rounded-full text-xs font-bold border transition-colors min-h-[40px] ${
              statusFilter === f.value
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 px-1">
        <p className="text-[11px] font-semibold text-slate-500">
          Showing {visiblePlayers.length} of {filtered.length} ({players.length} total)
        </p>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            id="mobile-btn-download-csv-photos"
            disabled={busyCsvMode !== null || players.length === 0}
            onClick={() => void handlePlayersCsvWithPhotos('download')}
            className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 active:bg-slate-100 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            id="mobile-btn-share-csv-photos"
            disabled={busyCsvMode !== null || players.length === 0}
            onClick={() => void handlePlayersCsvWithPhotos('share')}
            className="px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 active:bg-emerald-700 disabled:opacity-50"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share CSV (Photos)</span>
          </button>
        </div>
      </div>

      {/* Card list */}
      {filtered.length === 0 ? (
        <div className="px-4 py-10 rounded-2xl bg-white border border-dashed border-slate-300 text-center">
          <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-500">No players match your search.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {visiblePlayers.map((p) => {
            const badge = getStatusBadgeStyle(p.status);
            const soldTeam = p.soldToTeamId ? teams.find((t) => t.id === p.soldToTeamId) : null;
            return (
              <div key={p.id} className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-white border border-slate-200">
                <PlayerAvatar src={p.photoUrl || p.photo} name={p.name} className="w-12 h-12 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-sm text-slate-900 truncate">{p.name}</p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {p.code}
                    {p.village ? ` · ${p.village}` : ''}
                  </p>
                  {p.status === 'SOLD' && soldTeam && (
                    <p className="text-[11px] text-emerald-600 font-semibold truncate">
                      {soldTeam.shortCode} · {formatPoints(p.soldPrice || 0)}
                    </p>
                  )}
                </div>
                <span className={`shrink-0 text-[10px] font-black px-2.5 py-1 rounded-full ${badge.bg} ${badge.text}`}>
                  {p.status}
                </span>
              </div>
            );
          })}

          {filtered.length > visibleCount && (
            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + MOBILE_PAGE_SIZE)}
                className="flex-1 py-3 rounded-2xl bg-white border border-slate-300 text-slate-800 font-['Outfit'] font-bold text-xs min-h-[44px]"
              >
                Load {Math.min(MOBILE_PAGE_SIZE, filtered.length - visibleCount)} More
              </button>
              <button
                type="button"
                onClick={() => setVisibleCount(filtered.length)}
                className="px-4 py-3 rounded-2xl bg-indigo-600 text-white font-['Outfit'] font-bold text-xs min-h-[44px]"
              >
                Show All ({filtered.length})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
