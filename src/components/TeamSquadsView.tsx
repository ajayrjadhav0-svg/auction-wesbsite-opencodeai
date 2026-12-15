import React, { useState, useEffect } from 'react';
import {
  Trophy,
  Shield,
  Users,
  MapPin,
  CheckCircle,
  AlertTriangle,
  Printer,
  ChevronRight,
  ChevronDown,
  Share2,
  Star,
  Trash2,
} from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import { Team, Player } from '../types';
import {
  formatINR,
  formatPoints,
  getRoleBadgeStyle,
  getTeamStatusBadge,
} from '../utils/formatters';
import { TeamBadge } from './TeamBadge';
import { IconPlayerPicker } from './admin/IconPlayerPicker';

interface TeamSquadsViewProps {
  initialTeamId?: string;
}

export const TeamSquadsView: React.FC<TeamSquadsViewProps> = ({
  initialTeamId,
}) => {
  const { state, role, assignTeamIcon, removeTeamIcon, showNotification } = useAuction();
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const teams = state?.teams || [];
  const defaultId = initialTeamId || teams[0]?.id || '';
  const [selectedTeamId, setSelectedTeamId] = useState<string>(defaultId);

  useEffect(() => {
    if (initialTeamId) {
      setSelectedTeamId(initialTeamId);
    }
  }, [initialTeamId]);

  if (!state || teams.length === 0) {
    return <div className="p-8 text-slate-400">Loading team squads...</div>;
  }

  const { players, settings } = state;
  const currentTeam = teams.find((t) => t.id === selectedTeamId) || teams[0];

  // Squad players for current team (Icon players shown first)
  const squadPlayers = [...players.filter((p) => p.soldToTeamId === currentTeam.id)].sort(
    (a, b) => (a.isIcon === b.isIcon ? 0 : a.isIcon ? -1 : 1)
  );

  const statusBadge = getTeamStatusBadge(currentTeam.status);

  const handlePrint = () => {
    window.print();
  };

  const handleShareSquadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const { downloadOrShareAuctionPdf } = await import('../utils/pdfExport');
      const res = await downloadOrShareAuctionPdf(
        state,
        { type: 'single_team', teamId: currentTeam.id },
        'share'
      );
      if (res.outcome === 'shared') {
        showNotification('success', `Shared ${currentTeam.name} squad PDF!`);
      } else if (res.outcome === 'downloaded') {
        showNotification('success', `Saved ${res.fileName} — attach it directly in WhatsApp or Email!`);
      }
    } catch (err: any) {
      showNotification('error', 'Failed to generate squad PDF: ' + (err?.message || 'Error'));
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-6 pb-12 max-w-7xl mx-auto">
      {/* Team Dropdown Selector */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Users className="w-4 h-4 text-indigo-600 shrink-0" />
          <div>
            <label
              htmlFor="select-squad-team"
              className="block font-['Outfit'] font-black text-xs uppercase tracking-wider text-slate-700"
            >
              Select Team Squad
            </label>
            <span className="text-[11px] text-slate-500">
              Choose a franchise ({teams.length} teams) to view roster &amp; remaining purse
            </span>
          </div>
        </div>

        <div className="relative flex items-center w-full sm:w-80">
          <TeamBadge
            team={currentTeam}
            sizeClass="w-7 h-7 rounded-lg absolute left-2.5 pointer-events-none shadow-2xs"
            textClass="text-[10px]"
            useBadgeColors
          />
          <select
            id="select-squad-team"
            value={currentTeam.id}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            className="w-full pl-11 pr-9 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 font-['Outfit'] font-bold text-sm appearance-none cursor-pointer focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden transition-all"
          >
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name} ({team.shortCode}) — {team.totalPlayers}/{settings.maxSquadSize} Players
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 pointer-events-none" />
        </div>
      </div>

      {/* Selected Team Header Card */}
      <div className="p-5 md:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <TeamBadge
              team={currentTeam}
              sizeClass="w-14 h-14 rounded-2xl shadow-xs"
              textClass="text-xl"
              useBadgeColors
            />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-['Outfit'] font-black text-xl md:text-2xl text-slate-900 tracking-tight">
                  {currentTeam.name}
                </h2>
                <span
                  className={`text-[10px] font-bold px-2.5 py-0.5 rounded border uppercase tracking-wider ${statusBadge.bg} ${statusBadge.text} ${statusBadge.border}`}
                >
                  {currentTeam.status}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Purse: {formatPoints(settings.startingPoints)} pts • Max Squad Limit: {settings.maxSquadSize} Players
              </p>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] text-slate-500 block">Remaining Points</span>
              <span
                className={`font-mono font-bold text-sm ${
                  currentTeam.pointsRemaining < 0 ? 'text-rose-600' : 'text-emerald-600'
                }`}
              >
                {formatPoints(currentTeam.pointsRemaining)}
              </span>
            </div>

            <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] text-slate-500 block">Max Safe Bid</span>
              <span className="font-mono font-bold text-sm text-indigo-600">
                {formatPoints(currentTeam.maxSafeBid)}
              </span>
            </div>

            <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] text-slate-500 block">Penalty Cash</span>
              <span className="font-mono font-bold text-sm text-slate-800">
                {currentTeam.committeeCash > 0 ? (
                  <span className="text-rose-600 font-bold">{formatINR(currentTeam.committeeCash)}</span>
                ) : (
                  '₹0'
                )}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleShareSquadPdf()}
              disabled={isGeneratingPdf}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold flex items-center gap-1.5 transition-colors shadow-2xs"
              title="Download or Share this team's formatted squad PDF"
            >
              <Share2 className="w-4 h-4" />
              <span>{isGeneratingPdf ? 'Preparing PDF...' : 'Share Squad PDF'}</span>
            </button>

            <button
              onClick={handlePrint}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-4 h-4 text-slate-700" />
              <span>Print Squad</span>
            </button>
          </div>
        </div>
      </div>

      {/* Admin Icon Player Picker */}
      {role === 'admin' && (
        <IconPlayerPicker
          team={currentTeam}
          players={players}
          settings={settings}
          onAssignIcon={assignTeamIcon}
        />
      )}

      {/* SQUAD SLOTS (15 SLOTS DISPLAY) */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-indigo-600" />
            <h3 className="font-['Outfit'] font-black text-sm text-slate-900">
              OFFICIAL ROSTER ({squadPlayers.length} / {settings.maxSquadSize} SQUAD SLOTS FILLED)
            </h3>
          </div>
          <span className="text-xs font-mono font-bold text-slate-500">
            {settings.maxSquadSize - squadPlayers.length} Empty Slots Remaining
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-['Outfit'] uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-bold">SLOT #</th>
                <th className="py-3 px-4 font-bold">PLAYER NAME</th>
                <th className="py-3 px-3 font-bold">ROLE</th>
                <th className="py-3 px-4 font-bold text-right">POINTS ALLOCATED</th>
                {role === 'admin' && <th className="py-3 px-3 font-bold text-center">ACTION</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {Array.from({ length: settings.maxSquadSize }).map((_, index) => {
                const slotNumber = index + 1;
                const player = squadPlayers[index];

                if (player) {
                  const roleStyle = getRoleBadgeStyle(player.role);
                  return (
                    <tr key={player.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-bold text-slate-500">
                        #{slotNumber}
                      </td>
                      <td className="py-3 px-4 font-['Outfit'] font-bold text-slate-900">
                        <div className="flex items-center gap-2.5">
                          {(player.photoUrl || player.photo) ? (
                            <img
                              src={player.photoUrl || player.photo}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-7 h-7 rounded-lg object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center text-[10px] shrink-0 font-bold border border-indigo-100">
                              🏏
                            </div>
                          )}
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-indigo-600 text-xs">{player.code}</span>
                              <span className="text-slate-900">{player.name}</span>
                              {player.isIcon && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black uppercase">
                                  <Star className="w-2.5 h-2.5 fill-current" />
                                  ICON
                                </span>
                              )}
                            </div>
                            {player.village && (
                              <span className="text-[10px] text-slate-400 font-normal block">
                                📍 {player.village}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${roleStyle.bg} ${roleStyle.text} ${roleStyle.border}`}
                        >
                          {player.role}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {formatPoints(player.soldPrice)} pts
                      </td>
                      {role === 'admin' && (
                        <td className="py-3 px-3 text-center">
                          {player.isIcon ? (
                            <button
                              type="button"
                              onClick={() => void removeTeamIcon(currentTeam.id, player.id)}
                              title="Remove Icon Player back to Available pool"
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                }

                // Empty Slot Row
                return (
                  <tr key={`empty-${index}`} className="bg-slate-50/40 text-slate-400">
                    <td className="py-3 px-4 font-mono font-semibold">#{slotNumber}</td>
                    <td className="py-3 px-4 italic text-slate-400">Available Squad Slot</td>
                    <td className="py-3 px-3">—</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-400">—</td>
                    {role === 'admin' && <td className="py-3 px-3 text-center">—</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
