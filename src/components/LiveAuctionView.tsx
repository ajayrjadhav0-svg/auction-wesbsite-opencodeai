import React, { useEffect } from 'react';
import {
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  History,
} from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import {
  formatPoints,
  getRoleBadgeStyle,
  getStatusBadgeStyle,
  formatTransactionTime,
} from '../utils/formatters';
import { getDefaultAvatarForRole } from '../data/presetAvatars';

export const LiveAuctionView: React.FC = () => {
  const {
    state,
    role,
    reopenPlayer,
    navigatePlayer,
    getViewerShareUrl,
  } = useAuction();
  const [localViewerPlayerId, setLocalViewerPlayerId] = React.useState<number | null>(null);

  // Open the dedicated fullscreen stage — it auto-scales to fit whatever
  // screen is showing it (mobile, laptop, or big projector).
  const openFullscreenStage = () => {
    try {
      const url = new URL(getViewerShareUrl());
      url.searchParams.set('view', 'stage');
      window.open(url.toString(), '_blank', 'noopener,noreferrer');
    } catch {
      window.open(`${window.location.origin}/?view=stage&role=viewer`, '_blank');
    }
  };

  // Keyboard arrow navigation.
  // Admin: changes shared live player. Viewer: local-only preview (does not affect others).
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const dir = e.key === 'ArrowLeft' ? 'prev' : 'next';
      if (role === 'admin') {
        navigatePlayer(dir);
        return;
      }
      const players = state?.players || [];
      if (!players.length) return;
      setLocalViewerPlayerId((prev) => {
        const liveId = state?.bidding?.currentPlayerId;
        const currentId = prev ?? liveId;
        const idx = players.findIndex((p) => p.id === currentId);
        const safe = idx >= 0 ? idx : 0;
        const nextIdx = dir === 'next' ? (safe < players.length - 1 ? safe + 1 : 0) : (safe > 0 ? safe - 1 : players.length - 1);
        return players[nextIdx]?.id ?? prev ?? null;
      });
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigatePlayer, role, state?.bidding?.currentPlayerId, state?.players]);

  if (!state) {
    return <div className="p-8 text-slate-400">Loading live auction console...</div>;
  }

  const { players, teams, bidding } = state;

  // Admin controls the shared live player. Viewers can browse locally on this device only.
  const livePlayerId = bidding.currentPlayerId;
  const displayedPlayerId = role === 'admin' ? livePlayerId : (localViewerPlayerId ?? livePlayerId);

  const moveLocalPlayer = (direction: 'next' | 'prev') => {
    if (!players.length) return;
    const currentIndex = players.findIndex((p) => p.id === displayedPlayerId);
    const safeIndex = currentIndex >= 0 ? currentIndex : 0;
    const nextIndex =
      direction === 'next'
        ? (safeIndex < players.length - 1 ? safeIndex + 1 : 0)
        : (safeIndex > 0 ? safeIndex - 1 : players.length - 1);
    const next = players[nextIndex];
    if (next) setLocalViewerPlayerId(next.id);
  };

  const isViewingLive = displayedPlayerId === livePlayerId;

  // Active player on the hammer / local preview
  const currentPlayer =
    players.find((p) => p.id === displayedPlayerId) ||
    players.find((p) => p.id === livePlayerId) ||
    players[0] || {
      id: 1,
      code: 'P001',
      name: 'READY FOR AUCTION',
      role: 'All-Rounder',
      auctionOrder: 1,
      status: 'AVAILABLE',
      soldToTeamId: null,
      soldPrice: 0,
    };

  const roleStyle = getRoleBadgeStyle(currentPlayer.role);
  const statusStyle = getStatusBadgeStyle(currentPlayer.status);
  const soldTeam = teams.find((t) => t.id === currentPlayer.soldToTeamId) || null;
  const recentSales = (state.transactions || []).slice(0, 8);

  return (
    <div className="pb-4 max-w-xl md:max-w-2xl xl:max-w-3xl 2xl:max-w-4xl mx-auto w-full">
      {/* PROMINENT FULL-STAGE PLAYER SHOWCASE (COMPACT TO FIT SCREEN) */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-lg flex flex-col justify-between transition-all">
        <div>
          {/* Header: Player ID, Carousel Arrows, & Status */}
          <div className="py-2.5 px-3.5 sm:px-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                id="btn-prev-player-card"
                onClick={() => (role === 'admin' ? navigatePlayer('prev') : moveLocalPlayer('prev'))}
                title={role === 'admin' ? 'Previous Player (or use Left Arrow key)' : 'Previous player (only on your device)'}
                aria-label="Previous Player"
                className="p-1 rounded-lg bg-white/10 hover:bg-white/25 text-slate-200 hover:text-white transition-all active:scale-95"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <span className="font-mono font-black text-amber-300 text-sm sm:text-base px-2.5 py-0.5 rounded-lg bg-amber-400/20 border border-amber-400/30 shadow-2xs">
                {currentPlayer.code}
              </span>

              <span className="text-xs text-slate-300 font-extrabold tracking-wider uppercase">
                AUCTION #{currentPlayer.auctionOrder || 1}
              </span>

              <button
                id="btn-next-player-card"
                onClick={() => (role === 'admin' ? navigatePlayer('next') : moveLocalPlayer('next'))}
                title={role === 'admin' ? 'Next Player (or use Right Arrow key)' : 'Next player (only on your device)'}
                aria-label="Next Player"
                className="p-1 rounded-lg bg-white/10 hover:bg-white/25 text-slate-200 hover:text-white transition-all active:scale-95"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              {role !== 'admin' && !isViewingLive && (
                <button
                  onClick={() => setLocalViewerPlayerId(null)}
                  className="ml-1 px-2 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-[10px] font-bold border border-emerald-400/30"
                  title="Return to the admin's live player"
                >
                  LIVE
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-['Outfit'] font-black px-3 py-0.5 rounded-full border uppercase tracking-wider shadow-2xs ${statusStyle.bg} ${statusStyle.text} ${statusStyle.border}`}
              >
                {currentPlayer.status}
              </span>
              <button
                onClick={openFullscreenStage}
                title="Open fullscreen stage — auto-fits this phone, laptop or projector"
                aria-label="Open fullscreen stage"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/25 text-slate-200 hover:text-white transition-all active:scale-95"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Player Visual & Identity */}
          <div className="p-4 sm:p-5 text-center space-y-3.5">
            {(currentPlayer.photoUrl || currentPlayer.photo) ? (
              <div className="w-44 h-44 sm:w-56 sm:h-56 md:w-64 md:h-64 xl:w-80 xl:h-80 2xl:w-96 2xl:h-96 max-w-full mx-auto rounded-2xl overflow-hidden border-3 border-indigo-500 shadow-xl bg-slate-950 relative group ring-4 ring-indigo-500/20">
                <img
                  src={currentPlayer.photoUrl || currentPlayer.photo}
                  alt={currentPlayer.name}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = getDefaultAvatarForRole(currentPlayer.role);
                  }}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </div>
            ) : (
              <div className="w-44 h-44 sm:w-56 sm:h-56 md:w-64 md:h-64 xl:w-80 xl:h-80 2xl:w-96 2xl:h-96 max-w-full mx-auto rounded-2xl bg-gradient-to-br from-indigo-50 via-slate-100 to-indigo-100 border-3 border-indigo-300 flex flex-col items-center justify-center text-6xl sm:text-7xl xl:text-8xl shadow-xl relative ring-4 ring-indigo-500/10">
                <span>🏏</span>
                <span className="text-[11px] font-black font-['Outfit'] text-indigo-700 tracking-widest uppercase mt-2 bg-white/80 px-2.5 py-0.5 rounded-full border border-indigo-200">
                  {currentPlayer.role}
                </span>
              </div>
            )}

            <div className="space-y-2">
              <h2 className="font-['Outfit'] font-black text-2xl sm:text-3xl md:text-4xl xl:text-5xl 2xl:text-6xl text-slate-950 tracking-tight uppercase leading-none drop-shadow-2xs break-words">
                {currentPlayer.name}
              </h2>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                <span
                  className={`text-xs sm:text-sm font-black px-3.5 py-1 rounded-xl border shadow-2xs tracking-wide uppercase inline-flex items-center gap-1.5 ${roleStyle.bg} ${roleStyle.text} ${roleStyle.border}`}
                >
                  {currentPlayer.role}
                </span>
                {currentPlayer.village && (
                  <span className="text-xs sm:text-sm font-black px-3.5 py-1 rounded-xl bg-amber-50 text-amber-950 border border-amber-300 shadow-2xs tracking-wide uppercase inline-flex items-center gap-1">
                    📍 {currentPlayer.village}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Sale result banner — stays on screen until the admin loads the next player */}
          {currentPlayer.status !== 'AVAILABLE' && (
            <div
              className={`mx-4 mb-3 rounded-2xl overflow-hidden border-2 shadow-sm animate-in zoom-in-95 duration-200 ${
                currentPlayer.soldToTeamId && soldTeam
                  ? 'border-emerald-500/70'
                  : 'border-amber-400/70'
              }`}
            >
              {currentPlayer.soldToTeamId && soldTeam ? (
                <div>
                  <div className="bg-gradient-to-r from-emerald-600 to-emerald-500 text-white text-center py-1.5 font-['Outfit'] font-black tracking-[0.35em] uppercase text-xs sm:text-sm">
                    SOLD
                  </div>
                  <div className="px-3 py-3 bg-emerald-50/70 text-center space-y-1.5">
                    <p className="font-['Outfit'] font-black text-slate-950 text-base sm:text-lg leading-tight break-words">
                      {currentPlayer.name}
                    </p>
                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      <span className="text-slate-600 font-semibold text-xs sm:text-sm">sold to</span>
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-white font-['Outfit'] font-black text-xs sm:text-sm shadow-sm"
                        style={{ backgroundColor: soldTeam.color }}
                      >
                        {soldTeam.logo ? (
                          <img src={soldTeam.logo} alt={soldTeam.name} referrerPolicy="no-referrer" className="w-5 h-5 rounded-md object-cover bg-white shrink-0" />
                        ) : (
                          <span className="font-mono text-[10px] opacity-90">{soldTeam.shortCode}</span>
                        )}
                        <span>{soldTeam.name}</span>
                      </span>
                      <span className="text-slate-600 font-semibold text-xs sm:text-sm">for</span>
                      <span className="font-mono font-black text-emerald-700 text-lg sm:text-2xl">
                        {formatPoints(currentPlayer.soldPrice)} pts
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-gradient-to-r from-amber-500 to-amber-400 text-white text-center py-2 font-['Outfit'] font-black tracking-[0.35em] uppercase text-xs sm:text-sm">
                  UNSOLD — Back to pool
                </div>
              )}

              {role === 'admin' && (
                <button
                  onClick={() => reopenPlayer(currentPlayer.id)}
                  className="w-full py-2 bg-white text-rose-700 hover:bg-rose-50 border-t border-slate-200 text-xs font-bold flex items-center justify-center gap-1 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reopen for Live Bidding</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Player Bio Footer */}
        <div className="py-2.5 px-4 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 space-y-1.5">
          <div className="flex justify-between items-center">
            <span className="font-medium text-slate-500 uppercase tracking-wider text-[10px]">Category / Playing Role</span>
            <span className="font-black text-slate-900 text-xs sm:text-sm">{currentPlayer.role}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="font-medium text-slate-500 uppercase tracking-wider text-[10px]">Official Token Code</span>
            <span className="font-mono font-black text-indigo-700 text-xs sm:text-sm">{currentPlayer.code}</span>
          </div>
        </div>
      </div>

      {/* Recent Sale Log (read-only, live synced) */}
      <div className="mt-4 rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-indigo-600" />
            <h3 className="font-['Outfit'] font-black text-sm text-slate-900 tracking-tight">RECENT SALE LOG</h3>
          </div>
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{recentSales.length} shown</span>
        </div>

        {recentSales.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-slate-400">No sales yet. Sold players will appear here.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentSales.map((tx) => {
              const team = teams.find((t) => t.id === tx.teamId);
              const price = tx.soldPrice ?? (tx as any).points ?? (tx as any).amount ?? 0;
              return (
                <div key={tx.id} className="px-4 py-2.5 flex items-center gap-3 text-xs">
                  <span className="font-mono text-[10px] text-slate-400 w-16 shrink-0">{formatTransactionTime(tx.timestamp)}</span>
                  <span className="font-['Outfit'] font-bold text-slate-900 min-w-0 truncate flex-1">{tx.playerName}</span>
                  <span className="hidden sm:inline-flex items-center gap-1.5 min-w-0 max-w-[38%]">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: team?.color || '#64748b' }} />
                    <span className="text-slate-600 font-semibold truncate">{tx.teamName}</span>
                  </span>
                  <span className="font-mono font-black text-emerald-700 shrink-0">{formatPoints(price)} pts</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
