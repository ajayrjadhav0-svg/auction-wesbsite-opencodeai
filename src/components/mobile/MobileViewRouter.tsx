import React, { Suspense, lazy } from 'react';
import { ActiveNav } from '../../types';
import { useAuction } from '../../context/AuctionContext';

const MobileDashboardView = lazy(() =>
  import('./MobileDashboardView').then((m) => ({ default: m.MobileDashboardView }))
);
const MobileLiveAuctionView = lazy(() =>
  import('./MobileLiveAuctionView').then((m) => ({ default: m.MobileLiveAuctionView }))
);
const MobilePlayersView = lazy(() =>
  import('./MobilePlayersView').then((m) => ({ default: m.MobilePlayersView }))
);
const MobileTeamsView = lazy(() =>
  import('./MobileTeamsView').then((m) => ({ default: m.MobileTeamsView }))
);
const MobileSquadsView = lazy(() =>
  import('./MobileSquadsView').then((m) => ({ default: m.MobileSquadsView }))
);
const MobileHistoryView = lazy(() =>
  import('./MobileHistoryView').then((m) => ({ default: m.MobileHistoryView }))
);

const AnalyticsView = lazy(() =>
  import('../AnalyticsView').then((m) => ({ default: m.AnalyticsView }))
);
const SettingsView = lazy(() =>
  import('../SettingsView').then((m) => ({ default: m.SettingsView }))
);
const PlayerRegistrationView = lazy(() =>
  import('../PlayerRegistrationView').then((m) => ({ default: m.PlayerRegistrationView }))
);
const AdminPanel = lazy(() =>
  import('../AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
const AdminAccessGate = lazy(() =>
  import('../admin/AdminAccessGate').then((m) => ({ default: m.AdminAccessGate }))
);

interface MobileViewRouterProps {
  activeNav: ActiveNav;
  onSelectNav: (nav: ActiveNav) => void;
  onSelectTeamForSquad: (teamId: string) => void;
  selectedSquadTeamId: string;
  defaultTeamId: string;
}

/**
 * Maps `activeNav` to a mobile-optimised lazy-loaded view.
 */
export const MobileViewRouter: React.FC<MobileViewRouterProps> = ({
  activeNav,
  onSelectNav,
  onSelectTeamForSquad,
  selectedSquadTeamId,
  defaultTeamId,
}) => {
  const { role } = useAuction();

  const renderView = () => {
    switch (activeNav) {
      case 'dashboard':
        return <MobileDashboardView onNavigate={onSelectNav} onSelectTeamForSquad={onSelectTeamForSquad} />;
      case 'live-auction':
        return <MobileLiveAuctionView />;
      case 'players':
        return <MobilePlayersView />;
      case 'teams':
        return <MobileTeamsView onSelectTeamForSquad={onSelectTeamForSquad} />;
      case 'team-squads':
        return <MobileSquadsView initialTeamId={selectedSquadTeamId || defaultTeamId} />;
      case 'auction-history':
        return <MobileHistoryView />;
      case 'analytics':
        return <AnalyticsView />;
      case 'settings':
        return <SettingsView onSelectNav={onSelectNav} />;
      case 'register':
        return <PlayerRegistrationView onBackToApp={() => onSelectNav('dashboard')} />;
      case 'admin':
        return role === 'admin' ? (
          <AdminPanel onSelectNav={onSelectNav} />
        ) : (
          <AdminAccessGate
            onUnlockSuccess={() => onSelectNav('admin')}
            onReturnToDashboard={() => onSelectNav('dashboard')}
          />
        );
      default:
        return <MobileDashboardView onNavigate={onSelectNav} onSelectTeamForSquad={onSelectTeamForSquad} />;
    }
  };

  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-12 text-xs font-semibold text-slate-400">
          Loading...
        </div>
      }
    >
      {renderView()}
    </Suspense>
  );
};
