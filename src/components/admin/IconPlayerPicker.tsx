import React, { useState, useMemo } from 'react';
import { Star, Search, UserPlus, X } from 'lucide-react';
import { Player, Team, TournamentSettings } from '../../types';
import { PlayerAvatar } from '../PlayerAvatar';
import { getRoleBadgeStyle } from '../../utils/formatters';

interface IconPlayerPickerProps {
  team: Team;
  players: Player[];
  settings: TournamentSettings;
  onAssignIcon: (teamId: string, playerId: number, iconPrice?: number) => Promise<boolean>;
}

/**
 * Searchable player selector allowing an admin to pick Icon player(s) directly
 * from the registered player pool for a specific team squad.
 */
export const IconPlayerPicker: React.FC<IconPlayerPickerProps> = ({
  team,
  players,
  settings,
  onAssignIcon,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [iconPrice, setIconPrice] = useState<string>(String(settings.iconCostPerPlayer || 0));
  const [submittingId, setSubmittingId] = useState<number | null>(null);

  const availablePool = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players
      .filter((p) => p.status !== 'SOLD' && !p.soldToTeamId)
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          String(p.id) === q ||
          (p.srNo !== undefined && String(p.srNo) === q) ||
          (p.village || '').toLowerCase().includes(q) ||
          p.role.toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [players, search]);

  const currentIconsCount = players.filter((p) => p.soldToTeamId === team.id && p.isIcon).length;
  const maxSquad = settings.maxSquadSize || 15;
  const isSquadFull = team.totalPlayers >= maxSquad;

  const handleAssign = async (player: Player) => {
    const parsedPrice = Math.max(0, parseInt(iconPrice.replace(/[^0-9]/g, ''), 10) || 0);
    setSubmittingId(player.id);
    try {
      const ok = await onAssignIcon(team.id, player.id, parsedPrice);
      if (ok) {
        setSearch('');
      }
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs">
            <Star className="w-4 h-4 fill-current" />
          </div>
          <div>
            <span className="font-['Outfit'] font-black text-xs text-amber-950 uppercase tracking-wide block">
              Team Icon Players ({currentIconsCount}
              {settings.iconPlayersCount > 0 ? ` / ${settings.iconPlayersCount}` : ''})
            </span>
            <span className="text-[11px] text-amber-800 block">
              Pick icon players directly from the registered player pool
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          disabled={isSquadFull && !isOpen}
          className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-['Outfit'] font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
        >
          {isOpen ? <X className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
          <span>{isOpen ? 'Close Picker' : 'Choose Icon from Players'}</span>
        </button>
      </div>

      {isOpen && (
        <div className="pt-2 border-t border-amber-200/80 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="sm:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search player name, ID, SR No, or village..."
                className="w-full pl-8 pr-8 py-2 rounded-xl bg-white border border-amber-200 text-xs font-medium text-slate-900 focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 bg-white border border-amber-200 rounded-xl px-2.5 py-1.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase shrink-0">Icon Pts:</span>
              <input
                type="text"
                inputMode="numeric"
                value={iconPrice}
                onChange={(e) => setIconPrice(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="0"
                className="w-full text-xs font-mono font-bold text-slate-900 focus:outline-none text-right"
              />
            </div>
          </div>

          {isSquadFull && (
            <p className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5">
              {team.name} has reached {maxSquad}/{maxSquad} squad slots. Reopen a player first to add an icon.
            </p>
          )}

          <div className="max-h-56 overflow-y-auto divide-y divide-amber-100 rounded-xl border border-amber-200 bg-white">
            {availablePool.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">
                No unassigned players match your search.
              </div>
            ) : (
              availablePool.map((p) => {
                const roleStyle = getRoleBadgeStyle(p.role);
                const busy = submittingId === p.id;
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-amber-50/50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerAvatar
                        src={p.photoUrl || p.photo}
                        name={p.name}
                        className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-[11px] text-indigo-600">
                            {p.code}
                          </span>
                          <span className="font-['Outfit'] font-bold text-xs text-slate-900 truncate">
                            {p.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                          <span className={`px-1.5 py-0.2 rounded border font-semibold ${roleStyle.bg} ${roleStyle.text} ${roleStyle.border}`}>
                            {p.role}
                          </span>
                          {p.village && <span className="truncate">• {p.village}</span>}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy || isSquadFull}
                      onClick={() => void handleAssign(p)}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white font-['Outfit'] font-bold text-[11px] flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                    >
                      <Star className="w-3 h-3 fill-current" />
                      <span>{busy ? 'Adding...' : 'Set Icon'}</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
