import React, { useState, useEffect } from 'react';
import { Team } from '../types';

interface TeamBadgeProps {
  team?: Pick<Team, 'name' | 'shortCode' | 'color' | 'badgeBg' | 'badgeText' | 'logo'> | null;
  sizeClass?: string;
  textClass?: string;
  useBadgeColors?: boolean;
  className?: string;
}

/**
 * Renders a franchise team's uploaded logo when present, falling back cleanly
 * to the color-coded short-code badge if no logo is set or loading fails.
 */
export const TeamBadge: React.FC<TeamBadgeProps> = ({
  team,
  sizeClass = 'w-10 h-10 rounded-xl',
  textClass = 'text-xs',
  useBadgeColors = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [team?.logo]);

  const short = team?.shortCode || (team?.name || 'TM').slice(0, 3).toUpperCase();
  const bg = useBadgeColors ? team?.badgeBg || team?.color || '#4f46e5' : team?.color || '#4f46e5';
  const fg = useBadgeColors ? team?.badgeText || '#ffffff' : '#ffffff';

  if (team?.logo && !imgFailed) {
    return (
      <div
        className={`${sizeClass} overflow-hidden bg-white border border-slate-200 flex items-center justify-center shrink-0 ${className}`}
      >
        <img
          src={team.logo}
          alt={team.name || short}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} flex items-center justify-center font-['Outfit'] font-black shrink-0 ${textClass} ${className}`}
      style={{ backgroundColor: bg, color: fg }}
    >
      {short}
    </div>
  );
};
