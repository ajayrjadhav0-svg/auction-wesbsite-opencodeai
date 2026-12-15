import React from 'react';
import { X, RotateCcw, Star } from 'lucide-react';
import { Player, Team, TournamentSettings } from '../../types';
import { formatINR, formatPoints, getRoleBadgeStyle } from '../../utils/formatters';
import { TeamBadge } from '../TeamBadge';
import { IconPlayerPicker } from './IconPlayerPicker';

interface TeamSquadModalProps {
  isOpen: boolean;
  team: Team | null;
  players: Player[];
  settings: TournamentSettings;
  onClose: () => void;
  onReopenPlayer?: (playerId: number) => Promise<boolean>;
  onAssignIcon?: (teamId: string, playerId: number, iconPrice?: number) => Promise<boolean>;
  onRemoveIcon?: (teamId: string, playerId: number) => Promise<boolean>;
}

export const TeamSquadModal: React.FC<TeamSquadModalProps> = ({
  isOpen,
  team,
  players,
  settings,
  onClose,
  onReopenPlayer,
  onAssignIcon,
  onRemoveIcon,
}) => {
  if (!isOpen || !team) return null;

  const squadPlayers = [...players.filter((p) => p.soldToTeamId === team.id)].sort(
    (a, b) => (a.isIcon === b.isIcon ? 0 : a.isIcon ? -1 : 1)
  );

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-3xl w-full overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <TeamBadge team={team} sizeClass="w-12 h-12 rounded-2xl shadow-2xs" textClass="text-lg" />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-['Outfit'] font-black text-xl text-white">
                  {team.name}
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/10 text-white border border-white/20 uppercase font-mono">
                  {team.totalPlayers} / {settings.maxSquadSize} SQUAD SLOTS
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Remaining Purse: <span className="font-bold text-emerald-400">{formatPoints(team.pointsRemaining)} pts</span> • Max Safe Bid: <span className="font-bold text-indigo-400">{formatPoints(team.maxSafeBid)} pts</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Icon Player Selector + Squad Table */}
        <div className="p-4 overflow-y-auto flex-1 space-y-4">
          {onAssignIcon && (
            <IconPlayerPicker
              team={team}
              players={players}
              settings={settings}
              onAssignIcon={onAssignIcon}
            />
          )}

          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-['Outfit'] uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-bold">SLOT #</th>
                <th className="py-2.5 px-3 font-bold">PLAYER</th>
                <th className="py-2.5 px-2 font-bold">ROLE</th>
                <th className="py-2.5 px-3 font-bold text-right">POINTS</th>
                {(onReopenPlayer || onRemoveIcon) && <th className="py-2.5 px-2 text-center font-bold">ACTION</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {Array.from({ length: settings.maxSquadSize }).map((_, idx) => {
                const slot = idx + 1;
                const player = squadPlayers[idx];

                if (player) {
                  const roleStyle = getRoleBadgeStyle(player.role);
                  return (
                    <tr key={player.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-500">#{slot}</td>
                      <td className="py-2.5 px-3 font-['Outfit'] font-bold text-slate-900">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{player.code} - {player.name}</span>
                          {player.isIcon && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black uppercase">
                              <Star className="w-2.5 h-2.5 fill-current" />
                              ICON
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${roleStyle.bg} ${roleStyle.text} ${roleStyle.border}`}
                        >
                          {player.role}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                        {formatPoints(player.soldPrice)} pts
                      </td>
                      {(onReopenPlayer || onRemoveIcon) && (
                        <td className="py-2.5 px-2 text-center">
                          <button
                            onClick={() =>
                              player.isIcon && onRemoveIcon
                                ? void onRemoveIcon(team.id, player.id)
                                : onReopenPlayer?.(player.id)
                            }
                            title={
                              player.isIcon
                                ? 'Remove Icon Player back to Available'
                                : 'Rollback player sale back to Available'
                            }
                            className="p-1 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                }

                // Empty Slot
                return (
                  <tr key={`empty-${idx}`} className="bg-slate-50/40 text-slate-400">
                    <td className="py-2.5 px-3 font-mono font-semibold">#{slot}</td>
                    <td className="py-2.5 px-3 italic text-slate-400">Unfilled Squad Slot</td>
                    <td className="py-2.5 px-2">—</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-400">—</td>
                    {(onReopenPlayer || onRemoveIcon) && <td className="py-2.5 px-2">—</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
          <span className="text-slate-500">
            Total Points Spent: <strong className="text-slate-900 font-mono">{formatPoints(team.totalPointsSpent)} pts</strong>
            {team.committeeCash > 0 && (
              <span className="ml-3 text-rose-600 font-bold">
                Penalty Cash: {formatINR(team.committeeCash)}
              </span>
            )}
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition-colors"
          >
            Close Roster
          </button>
        </div>
      </div>
    </div>
  );
};
