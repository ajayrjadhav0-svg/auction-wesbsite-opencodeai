import React, { useState, useEffect } from 'react';
import { RotateCcw, ChevronDown, Share2, Star } from 'lucide-react';
import { useAuction } from '../../context/AuctionContext';
import { formatPoints } from '../../utils/formatters';
import { PlayerAvatar } from '../PlayerAvatar';
import { TeamBadge } from '../TeamBadge';
import { IconPlayerPicker } from '../admin/IconPlayerPicker';

interface MobileSquadsViewProps {
  initialTeamId?: string;
}

/** Mobile squad roster — dropdown selector to pick a team, then a simple roster list. */
export const MobileSquadsView: React.FC<MobileSquadsViewProps> = ({ initialTeamId }) => {
  const { state, role, reopenPlayer, assignTeamIcon, removeTeamIcon, showNotification } = useAuction();
  const teams = state?.teams || [];
  const players = state?.players || [];
  const settings = state?.settings;
  const maxSquad = settings?.maxSquadSize ?? 15;

  const [selectedId, setSelectedId] = useState<string>(initialTeamId || teams[0]?.id || '');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  useEffect(() => {
    if (initialTeamId) {
      setSelectedId(initialTeamId);
    }
  }, [initialTeamId]);

  const team = teams.find((t) => t.id === selectedId) || teams[0];

  if (!team) {
    return <div className="px-4 py-10 text-center text-sm text-slate-500">No teams configured yet.</div>;
  }

  const squad = [...players.filter((p) => p.soldToTeamId === team.id)].sort(
    (a, b) => (a.isIcon === b.isIcon ? 0 : a.isIcon ? -1 : 1)
  );

  const handleSharePdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const { downloadOrShareAuctionPdf } = await import('../../utils/pdfExport');
      const res = await downloadOrShareAuctionPdf(
        state,
        { type: 'single_team', teamId: team.id },
        'share'
      );
      if (res.outcome === 'shared') {
        showNotification('success', `Shared ${team.name} squad PDF!`);
      } else if (res.outcome === 'downloaded') {
        showNotification('success', `Saved ${res.fileName} — attach it in WhatsApp!`);
      }
    } catch (err: any) {
      showNotification('error', 'Failed to create PDF: ' + (err?.message || 'Error'));
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Team dropdown selector */}
      <div className="p-3 rounded-2xl bg-white border border-slate-200 space-y-1.5">
        <label
          htmlFor="mobile-squad-team-select"
          className="block text-[10px] font-black text-slate-400 uppercase tracking-wider px-0.5"
        >
          Select Team ({teams.length})
        </label>
        <div className="relative flex items-center">
          <TeamBadge
            team={team}
            sizeClass="w-8 h-8 rounded-xl absolute left-2 pointer-events-none"
            textClass="text-[11px]"
            useBadgeColors
          />
          <select
            id="mobile-squad-team-select"
            value={team.id}
            onChange={(e) => setSelectedId(e.target.value)}
            className="w-full min-h-[44px] pl-12 pr-9 py-2 rounded-xl bg-slate-50 border border-slate-200 font-['Outfit'] font-bold text-sm text-slate-900 appearance-none focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
          >
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.shortCode}) — {t.totalPlayers}/{maxSquad}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 pointer-events-none" />
        </div>
      </div>

      {/* Team budget header */}
      <div className="px-4 py-3 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Squad</p>
          <p className="font-['Outfit'] font-black text-lg text-slate-900 leading-tight">
            {squad.length} <span className="text-sm text-slate-400">/ {maxSquad}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleSharePdf()}
          disabled={isGeneratingPdf}
          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-['Outfit'] font-bold text-xs flex items-center gap-1.5 min-h-[40px]"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>{isGeneratingPdf ? 'PDF...' : 'Share PDF'}</span>
        </button>
        <div className="text-right">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Remaining</p>
          <p className="font-['Outfit'] font-black text-lg text-emerald-600 leading-tight">
            {formatPoints(team.pointsRemaining)}
          </p>
        </div>
      </div>

      {/* Admin Icon Player Picker */}
      {role === 'admin' && settings && (
        <IconPlayerPicker
          team={team}
          players={players}
          settings={settings}
          onAssignIcon={assignTeamIcon}
        />
      )}

      {/* Roster */}
      {squad.length === 0 ? (
        <div className="px-4 py-10 rounded-2xl bg-white border border-dashed border-slate-300 text-center text-sm text-slate-500">
          No players bought yet.
        </div>
      ) : (
        <div className="space-y-2">
          {squad.map((p, i) => (
            <div key={p.id} className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-white border border-slate-200">
              <span className="w-6 text-center font-mono text-xs text-slate-400 shrink-0">{i + 1}</span>
              <PlayerAvatar src={p.photoUrl || p.photo} name={p.name} className="w-11 h-11 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="font-bold text-sm text-slate-900 truncate">{p.name}</p>
                  {p.isIcon && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-black uppercase shrink-0">
                      <Star className="w-2.5 h-2.5 fill-current" />
                      ICON
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 truncate">
                  {p.role}
                  {p.village ? ` · ${p.village}` : ''}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-['Outfit'] font-black text-sm text-emerald-600">{formatPoints(p.soldPrice || 0)}</p>
                {role === 'admin' && (
                  <button
                    onClick={() =>
                      p.isIcon ? void removeTeamIcon(team.id, p.id) : void reopenPlayer(p.id)
                    }
                    title={p.isIcon ? 'Remove Icon' : 'Reopen player'}
                    className="mt-0.5 text-[10px] font-bold text-slate-400 hover:text-amber-600 flex items-center gap-0.5 justify-end min-h-[24px]"
                  >
                    <RotateCcw className="w-3 h-3" /> {p.isIcon ? 'Remove Icon' : 'Reopen'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
