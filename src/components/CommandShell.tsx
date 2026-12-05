import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  CheckSquare,
  LayoutDashboard,
  LayoutGrid,
  Menu,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Target,
  Timer,
  WifiOff,
  X,
} from 'lucide-react';
import { useNexora } from '../context/NexoraContext';
import { PageId } from '../types/nexora';
import { CommandPalette } from './CommandPalette';

interface NavItem {
  id: PageId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'assistant', label: 'AI Assistant', shortLabel: 'AI', icon: Bot },
  { id: 'tasks', label: 'Projects & Tasks', shortLabel: 'Tasks', icon: CheckSquare },
  { id: 'goals', label: 'Goals & Habits', shortLabel: 'Goals', icon: Target },
  { id: 'analytics', label: 'Analytics', shortLabel: 'Stats', icon: BarChart3 },
  { id: 'focus', label: 'Focus Mode', shortLabel: 'Focus', icon: Timer },
  { id: 'widgets', label: 'Widget Hub', shortLabel: 'Widgets', icon: LayoutGrid },
  { id: 'notifications', label: 'Alerts', shortLabel: 'Alerts', icon: Bell },
  { id: 'security', label: 'Security & OTA', shortLabel: 'Security', icon: ShieldCheck },
  { id: 'ai_governance', label: 'AI Security & Scale', shortLabel: 'AI Ops', icon: ShieldAlert },
  { id: 'settings', label: 'Profile & Settings', shortLabel: 'Settings', icon: Settings },
];

const MOBILE_PRIMARY_TABS: PageId[] = ['dashboard', 'tasks', 'assistant', 'focus'];

export function CommandShell({ children }: { children: React.ReactNode }) {
  const {
    activePage,
    setActivePage,
    profile,
    unreadCount,
    isOffline,
    hasPendingWrites,
    toastMessage,
    setCommandPaletteOpen,
  } = useNexora();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage) || NAV_ITEMS[0];
  const accent = profile?.accentTheme || 'cyan';

  const activeAccentClass =
    accent === 'purple'
      ? 'bg-purple-500/15 text-purple-200 border-purple-400/40'
      : accent === 'blue'
      ? 'bg-blue-500/15 text-blue-200 border-blue-400/40'
      : 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40';

  const handleSelectPage = (id: PageId) => {
    setActivePage(id);
    setMobileDrawerOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#05070E] text-slate-100 nexora-grid-bg flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-slate-800/80 bg-[#070B16]/90 backdrop-blur-xl px-4 py-6 justify-between">
        <div className="space-y-7">
          <div className="px-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => handleSelectPage('dashboard')}
              className="text-xl font-bold tracking-tight text-white font-display whitespace-nowrap shrink-0"
            >
              NEXORA
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label="Open global command palette"
            className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-cyan-400/40 text-slate-400 hover:text-slate-100 flex items-center justify-between gap-2 transition-colors"
          >
            <span className="flex items-center gap-2.5 text-xs font-medium truncate">
              <Search className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <span className="truncate">Command Search</span>
            </span>
            <kbd className="text-[11px] font-mono text-slate-500 shrink-0">Ctrl K</kbd>
          </button>

          <nav className="space-y-1" aria-label="Primary workspaces">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectPage(item.id)}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                    isActive
                      ? activeAccentClass
                      : 'border-transparent text-slate-400 hover:text-slate-100 hover:bg-slate-900/70'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-sm font-medium truncate">{item.label}</span>
                  </span>
                  {item.id === 'notifications' && unreadCount > 0 && (
                    <span className="text-xs font-mono tabular-nums text-cyan-300 shrink-0">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => handleSelectPage('settings')}
          className="w-full p-3 rounded-2xl nexora-glass hover:border-cyan-400/30 transition-colors flex items-center gap-3 text-left"
        >
          <img
            src="/src/assets/images/nexora_avatar_emblem_1796452712671.jpg"
            alt="User avatar"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover shrink-0 border border-slate-700"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-white truncate">
              {profile?.displayName || 'Operator'}
            </p>
            <p className="text-xs text-slate-400 truncate">
              {profile?.roleTitle || 'Command Center'}
            </p>
          </div>
        </button>
      </aside>

      {/* Mobile & Tablet Top App Bar (compact 48px to stay well under 15% mobile sticky cap) */}
      <header className="lg:hidden sticky top-0 z-30 h-12 px-4 border-b border-slate-800/80 bg-[#070B16]/90 backdrop-blur-md flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => handleSelectPage('dashboard')}
          className="text-base font-bold tracking-tight text-white font-display whitespace-nowrap shrink-0"
        >
          NEXORA
        </button>

        <span className="text-sm font-medium text-slate-300 truncate">
          {currentNav.label}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label="Open command search"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleSelectPage('notifications')}
            aria-label="Open notifications"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white relative"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 text-[10px] font-mono tabular-nums text-cyan-300">
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
        {/* Desktop Top Header */}
        <div className="hidden lg:flex items-center justify-between gap-8 px-8 h-16 border-b border-slate-800/70 bg-[#05070E]/60 backdrop-blur-md sticky top-0 z-20">
          <h1 className="text-lg font-semibold text-white whitespace-nowrap shrink-0">
            {currentNav.label}
          </h1>

          <div className="flex items-center gap-6 text-sm text-slate-400">
            <button
              type="button"
              onClick={() => handleSelectPage('assistant')}
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Ask AI
            </button>
            <button
              type="button"
              onClick={() => handleSelectPage('focus')}
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Focus Timer
            </button>
            <button
              type="button"
              onClick={() => handleSelectPage('notifications')}
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Alerts{unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleSelectPage('tasks')}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
          >
            New Task
          </button>
        </div>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
          {isOffline && (
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-amber-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="truncate">
                  Offline mode — viewing cached workspace. Changes to tasks and projects are saved locally.
                </span>
              </div>
              {hasPendingWrites && (
                <span className="text-xs font-mono text-amber-200 shrink-0">
                  Queued to sync
                </span>
              )}
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (56px height) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe bg-[#070B16]/95 backdrop-blur-lg border-t border-slate-800/80 grid grid-cols-5 items-center"
      >
        {MOBILE_PRIMARY_TABS.map((tabId) => {
          const item = NAV_ITEMS.find((n) => n.id === tabId)!;
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectPage(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isActive ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight">{item.shortLabel}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
            !MOBILE_PRIMARY_TABS.includes(activePage)
              ? 'text-cyan-300'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] font-medium tracking-tight">More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {mobileDrawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-[#0B1020] border-t border-slate-700/80 p-5 pb-8 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">All Command Modules</span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPage(item.id)}
                    className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                      isActive
                        ? activeAccentClass
                        : 'bg-slate-900/70 border-slate-800 text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-sm font-medium truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Global Ctrl+K / Cmd+K Command Palette */}
      <CommandPalette />

      {/* Subtle Action Toast */}
      {toastMessage && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 px-4 py-2.5 rounded-xl bg-slate-900/95 border border-cyan-400/40 text-sm text-cyan-100 shadow-lg backdrop-blur-md">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
