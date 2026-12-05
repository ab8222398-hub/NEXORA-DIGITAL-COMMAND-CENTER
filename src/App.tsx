import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CommandShell } from './components/CommandShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NexoraProvider, useNexora } from './context/NexoraContext';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { AiGovernancePage } from './pages/AiGovernancePage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DashboardPage } from './pages/DashboardPage';
import { FocusModePage } from './pages/FocusModePage';
import { GoalsHabitsPage } from './pages/GoalsHabitsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';
import { ProjectsTasksPage } from './pages/ProjectsTasksPage';
import { SecurityThreatPage } from './pages/SecurityThreatPage';
import { WelcomeAuthPage } from './pages/WelcomeAuthPage';
import { WidgetMarketplacePage } from './pages/WidgetMarketplacePage';

function NexoraWorkspaceRouter() {
  const {
    authReady,
    firebaseUser,
    isEmailVerified,
    twoFactorLoaded,
    canEnterWorkspace,
    profile,
    dataLoading,
    activePage,
  } = useNexora();

  if (
    !authReady ||
    (firebaseUser && isEmailVerified && !twoFactorLoaded) ||
    (firebaseUser && isEmailVerified && canEnterWorkspace && dataLoading && !profile)
  ) {
    return (
      <div className="min-h-screen bg-[#05070E] text-slate-100 nexora-grid-bg flex flex-col items-center justify-center gap-4 p-6">
        <div className="w-12 h-12 rounded-2xl border-2 border-cyan-400/30 border-t-cyan-400 animate-spin" />
        <p className="text-sm font-medium text-slate-300">Loading NEXORA Command Center...</p>
      </div>
    );
  }

  if (!firebaseUser || !isEmailVerified || !canEnterWorkspace || !profile?.onboardingCompleted) {
    return <WelcomeAuthPage />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'assistant':
        return <AiAssistantPage />;
      case 'tasks':
        return <ProjectsTasksPage />;
      case 'goals':
        return <GoalsHabitsPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'focus':
        return <FocusModePage />;
      case 'widgets':
        return <WidgetMarketplacePage />;
      case 'notifications':
        return <NotificationsPage />;
      case 'security':
        return <SecurityThreatPage />;
      case 'ai_governance':
        return <AiGovernancePage />;
      case 'settings':
        return <ProfileSettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <CommandShell>
      <AnimatePresence mode="wait">
        <motion.div
          key={activePage}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
        >
          {renderPage()}
        </motion.div>
      </AnimatePresence>
    </CommandShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <NexoraProvider>
        <NexoraWorkspaceRouter />
      </NexoraProvider>
    </ErrorBoundary>
  );
}
