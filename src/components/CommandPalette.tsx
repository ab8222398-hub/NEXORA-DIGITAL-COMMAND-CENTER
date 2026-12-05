import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  Bot,
  CheckCircle2,
  CheckSquare,
  Circle,
  CornerDownLeft,
  FolderKanban,
  LayoutDashboard,
  LayoutGrid,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Target,
  Timer,
  X,
} from 'lucide-react';
import { useNexora } from '../context/NexoraContext';
import { PriorityBadge } from './PriorityBadge';
import { PriorityLevel } from '../types/nexora';

type PaletteScope = 'all' | 'ai' | 'projects' | 'tasks' | 'settings';

interface PaletteItem {
  id: string;
  group: 'AI Actions' | 'Projects' | 'Tasks' | 'Settings' | 'Workspaces';
  title: string;
  subtitle: string;
  searchTokens: string;
  icon: React.ReactNode;
  priority?: PriorityLevel;
  actionHint: string;
  onSelect: () => void;
}

const SCOPE_TABS: { id: PaletteScope; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'ai', label: 'AI Actions' },
  { id: 'projects', label: 'Projects' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'settings', label: 'Settings' },
];

export function CommandPalette() {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    triggerAiAction,
    navigateWithIntent,
    projects,
    tasks,
    profile,
    unreadCount,
    securityEvents,
    otaRules,
    aiPolicy,
    aiWorkloads,
  } = useNexora();

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<PaletteScope>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape' && commandPaletteOpen) {
        e.preventDefault();
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [commandPaletteOpen, setCommandPaletteOpen]);

  useEffect(() => {
    if (!commandPaletteOpen) return;
    setQuery('');
    setScope('all');
    setSelectedIndex(0);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [commandPaletteOpen]);

  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const allItems = useMemo<PaletteItem[]>(() => {
    const trimmed = query.trim();
    const items: PaletteItem[] = [];

    if (trimmed) {
      items.push({
        id: 'ai-custom-prompt',
        group: 'AI Actions',
        title: `Ask NEXORA AI: "${trimmed}"`,
        subtitle: 'Send directly to your workspace AI assistant',
        searchTokens: trimmed.toLowerCase(),
        icon: <Bot className="w-4 h-4 text-cyan-300" />,
        actionHint: 'Run AI',
        onSelect: () => triggerAiAction(trimmed, true),
      });
    }

    const aiPresets: Array<{
      id: string;
      title: string;
      subtitle: string;
      prompt: string;
      keywords: string;
    }> = [
      {
        id: 'ai-prioritize',
        title: 'AI: Prioritize my open tasks',
        subtitle: 'Rank active tasks by urgency, due date, and estimated effort',
        prompt:
          'Prioritize my open tasks for today based on priority levels, due dates, and estimated duration.',
        keywords: 'ai prioritize tasks queue schedule plan today',
      },
      {
        id: 'ai-focus-plan',
        title: 'AI: Build a 90-minute focus plan',
        subtitle: 'Generate a structured deep-work block from your queue',
        prompt:
          'Create a structured 90-minute focus plan using my highest-priority open tasks and projects.',
        keywords: 'ai focus timer deep work sprint plan block',
      },
      {
        id: 'ai-bottlenecks',
        title: 'AI: Identify project bottlenecks',
        subtitle: 'Scan active projects and deadlines for risks',
        prompt:
          'Review my active projects and open tasks to identify bottlenecks, blocked milestones, or upcoming deadline risks.',
        keywords: 'ai bottlenecks projects analyze risks review',
      },
      {
        id: 'ai-goals-review',
        title: 'AI: Review goals & habit momentum',
        subtitle: 'Suggest next milestones based on current streaks',
        prompt:
          'Evaluate my active goals and daily habit streaks and suggest the highest-impact next actions.',
        keywords: 'ai goals habits streaks review milestones analytics',
      },
      {
        id: 'ai-security-posture',
        title: 'AI: Analyze device posture & OTA rules',
        subtitle: `${securityEvents.filter((e) => e.status === 'open').length} open threat alerts · ${otaRules.filter((r) => r.enabled).length} active OTA rules`,
        prompt:
          'Evaluate my device integrity, anti-hooking posture, session fraud prevention status, and active OTA security rules, and suggest hardening priorities.',
        keywords: 'ai security integrity anti tampering hooking session fraud ota rules threats',
      },
      {
        id: 'ai-governance-audit',
        title: 'AI: Audit AI workload risk & compliance',
        subtitle: `${aiWorkloads.length} traced runs · ${(aiPolicy?.complianceFramework || 'SOC2')} active`,
        prompt:
          'Evaluate my production AI workload traces, PII redaction coverage, rate limits, and compliance posture, and suggest concrete optimizations.',
        keywords: 'ai security workload governance compliance soc2 gdpr hipaa redaction injection scale',
      },
    ];

    for (const preset of aiPresets) {
      items.push({
        id: preset.id,
        group: 'AI Actions',
        title: preset.title,
        subtitle: preset.subtitle,
        searchTokens: `${preset.title} ${preset.subtitle} ${preset.keywords}`.toLowerCase(),
        icon: <Bot className="w-4 h-4 text-cyan-300" />,
        actionHint: 'Run AI',
        onSelect: () => triggerAiAction(preset.prompt, true),
      });
    }

    for (const proj of projects) {
      const projTasks = tasks.filter((t) => t.projectId === proj.id);
      const openCount = projTasks.filter((t) => t.status !== 'done').length;
      items.push({
        id: `proj-${proj.id}`,
        group: 'Projects',
        title: proj.title,
        subtitle: `${proj.status} · ${openCount} open of ${projTasks.length} tasks${
          proj.dueDate ? ` · due ${proj.dueDate}` : ''
        }`,
        searchTokens: `${proj.title} ${proj.description} ${proj.status} ${proj.priority} project`.toLowerCase(),
        icon: <FolderKanban className="w-4 h-4 text-blue-300" />,
        priority: proj.priority,
        actionHint: 'Open Project',
        onSelect: () => navigateWithIntent('tasks', { projectId: proj.id }),
      });
    }

    for (const task of tasks) {
      const linkedProj = task.projectId ? projectMap.get(task.projectId) : undefined;
      const statusLabel =
        task.status === 'done'
          ? 'Done'
          : task.status === 'in_progress'
            ? 'In progress'
            : 'To do';
      items.push({
        id: `task-${task.id}`,
        group: 'Tasks',
        title: task.title,
        subtitle: `${statusLabel} · ${task.estimatedMinutes}m${
          linkedProj ? ` · ${linkedProj.title}` : ''
        }${task.dueDate ? ` · due ${task.dueDate}` : ''}`,
        searchTokens: `${task.title} ${task.notes} ${task.priority} ${task.status} ${
          linkedProj?.title || ''
        } task`.toLowerCase(),
        icon:
          task.status === 'done' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          ) : (
            <Circle className="w-4 h-4 text-slate-400" />
          ),
        priority: task.priority,
        actionHint: 'Open Task',
        onSelect: () =>
          navigateWithIntent('tasks', {
            projectId: task.projectId || 'all',
            taskQuery: task.title,
          }),
      });
    }

    const settingsItems: Array<{
      id: string;
      title: string;
      subtitle: string;
      keywords: string;
      onSelect: () => void;
    }> = [
      {
        id: 'setting-identity',
        title: 'Display Name & Role Title',
        subtitle: `Settings · Current: ${profile?.displayName || 'Operator'}`,
        keywords: 'settings profile name role title identity operator',
        onSelect: () => navigateWithIntent('settings', { settingSection: 'identity' }),
      },
      {
        id: 'setting-theme',
        title: 'Command Accent Theme',
        subtitle: `Settings · Active theme: ${profile?.accentTheme || 'cyan'}`,
        keywords: 'settings theme color cyan blue purple ultraviolet accent',
        onSelect: () => navigateWithIntent('settings', { settingSection: 'theme' }),
      },
      {
        id: 'setting-focus-target',
        title: 'Daily Focus Target',
        subtitle: `Settings · Currently ${profile?.dailyFocusTargetMinutes || 120} minutes/day`,
        keywords: 'settings focus target minutes daily goal duration',
        onSelect: () => navigateWithIntent('settings', { settingSection: 'focus_target' }),
      },
      {
        id: 'setting-sound',
        title: 'Focus Completion Chime',
        subtitle: `Settings · Audio alert ${profile?.soundEnabled ?? true ? 'enabled' : 'muted'}`,
        keywords: 'settings sound audio chime mute volume timer',
        onSelect: () => navigateWithIntent('settings', { settingSection: 'sound' }),
      },
      {
        id: 'setting-account',
        title: 'Account Session & Sign Out',
        subtitle: 'Settings · Manage verified account session',
        keywords: 'settings account security email logout sign out',
        onSelect: () => navigateWithIntent('settings', { settingSection: 'account' }),
      },
      {
        id: 'setting-widgets',
        title: 'Customize Dashboard Widgets',
        subtitle: 'Widget Hub · Enable, hide, or reorder overview modules',
        keywords: 'settings widgets marketplace customize dashboard layout',
        onSelect: () => navigateWithIntent('widgets'),
      },
    ];

    for (const s of settingsItems) {
      items.push({
        id: s.id,
        group: 'Settings',
        title: s.title,
        subtitle: s.subtitle,
        searchTokens: `${s.title} ${s.subtitle} ${s.keywords}`.toLowerCase(),
        icon: <Sliders className="w-4 h-4 text-purple-300" />,
        actionHint: 'Configure',
        onSelect: s.onSelect,
      });
    }

    const navDestinations: Array<{
      id: string;
      title: string;
      subtitle: string;
      keywords: string;
      icon: React.ReactNode;
      onSelect: () => void;
    }> = [
      {
        id: 'nav-dashboard',
        title: 'Overview Dashboard',
        subtitle: 'Command grid, live clock, and modular widgets',
        keywords: 'home overview dashboard widgets',
        icon: <LayoutDashboard className="w-4 h-4 text-slate-300" />,
        onSelect: () => navigateWithIntent('dashboard'),
      },
      {
        id: 'nav-tasks',
        title: 'Projects & Tasks',
        subtitle: `${projects.length} projects · ${tasks.filter((t) => t.status !== 'done').length} open tasks`,
        keywords: 'projects tasks board queue manage',
        icon: <CheckSquare className="w-4 h-4 text-slate-300" />,
        onSelect: () => navigateWithIntent('tasks'),
      },
      {
        id: 'nav-goals',
        title: 'Goals & Habits',
        subtitle: 'Milestones and daily streak matrix',
        keywords: 'goals habits streaks milestones',
        icon: <Target className="w-4 h-4 text-slate-300" />,
        onSelect: () => navigateWithIntent('goals'),
      },
      {
        id: 'nav-analytics',
        title: 'Productivity Analytics',
        subtitle: 'Focus charts, task completion, and consistency metrics',
        keywords: 'analytics charts productivity stats metrics',
        icon: <BarChart3 className="w-4 h-4 text-slate-300" />,
        onSelect: () => navigateWithIntent('analytics'),
      },
      {
        id: 'nav-focus',
        title: 'Focus Mode Timer',
        subtitle: 'Deep work, sprint, and recovery timer sessions',
        keywords: 'focus timer pomodoro deep work session',
        icon: <Timer className="w-4 h-4 text-slate-300" />,
        onSelect: () => navigateWithIntent('focus'),
      },
      {
        id: 'nav-notifications',
        title: 'Alerts & Reminders',
        subtitle: `${unreadCount} unread notifications`,
        keywords: 'notifications alerts reminders',
        icon: <Bell className="w-4 h-4 text-slate-300" />,
        onSelect: () => navigateWithIntent('notifications'),
      },
      {
        id: 'nav-assistant',
        title: 'Open AI Assistant',
        subtitle: 'Full conversational workspace intelligence',
        keywords: 'ai assistant chat conversation',
        icon: <Bot className="w-4 h-4 text-slate-300" />,
        onSelect: () => navigateWithIntent('assistant'),
      },
      {
        id: 'nav-widgets',
        title: 'Widget Hub',
        subtitle: 'Enable or reorder dashboard modules',
        keywords: 'widgets hub marketplace',
        icon: <LayoutGrid className="w-4 h-4 text-slate-300" />,
        onSelect: () => navigateWithIntent('widgets'),
      },
      {
        id: 'nav-security',
        title: 'Security & OTA Threat Dashboard',
        subtitle: `${securityEvents.filter((e) => e.status === 'open').length} open threats · ${otaRules.filter((r) => r.enabled).length} active OTA rules`,
        keywords: 'security threat integrity tampering hooking session fraud ota rules attestation devices',
        icon: <ShieldCheck className="w-4 h-4 text-cyan-300" />,
        onSelect: () => navigateWithIntent('security'),
      },
      {
        id: 'nav-ai-governance',
        title: 'AI Security & Scale Console',
        subtitle: `${aiWorkloads.length} traced runs · ${(aiPolicy?.complianceFramework || 'SOC2')} guardrails`,
        keywords: 'ai security governance compliance pii redaction prompt injection telemetry audit rate limit',
        icon: <ShieldAlert className="w-4 h-4 text-purple-300" />,
        onSelect: () => navigateWithIntent('ai_governance'),
      },
      {
        id: 'nav-settings',
        title: 'Profile & Settings',
        subtitle: 'Account details, theme, and daily focus preferences',
        keywords: 'profile settings preferences',
        icon: <Settings className="w-4 h-4 text-slate-300" />,
        onSelect: () => navigateWithIntent('settings'),
      },
    ];

    for (const nav of navDestinations) {
      items.push({
        id: nav.id,
        group: 'Workspaces',
        title: nav.title,
        subtitle: nav.subtitle,
        searchTokens: `${nav.title} ${nav.subtitle} ${nav.keywords}`.toLowerCase(),
        icon: nav.icon,
        actionHint: 'Go to page',
        onSelect: nav.onSelect,
      });
    }

    return items;
  }, [
    query,
    projects,
    tasks,
    projectMap,
    profile,
    unreadCount,
    securityEvents,
    otaRules,
    aiPolicy,
    aiWorkloads,
    triggerAiAction,
    navigateWithIntent,
  ]);

  const filteredItems = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const byScope = allItems.filter((item) => {
      if (scope === 'ai') return item.group === 'AI Actions';
      if (scope === 'projects') return item.group === 'Projects';
      if (scope === 'tasks') return item.group === 'Tasks';
      if (scope === 'settings') return item.group === 'Settings';
      return true;
    });

    if (tokens.length === 0) {
      if (scope === 'all') {
        const ai = byScope.filter((i) => i.group === 'AI Actions').slice(0, 3);
        const projs = byScope.filter((i) => i.group === 'Projects').slice(0, 4);
        const tks = byScope.filter((i) => i.group === 'Tasks').slice(0, 5);
        const sets = byScope.filter((i) => i.group === 'Settings').slice(0, 4);
        const navs = byScope.filter((i) => i.group === 'Workspaces').slice(0, 4);
        return [...ai, ...projs, ...tks, ...sets, ...navs];
      }
      return byScope.slice(0, 20);
    }

    return byScope
      .filter((item) => {
        if (item.id === 'ai-custom-prompt') return true;
        return tokens.every((tok) => item.searchTokens.includes(tok));
      })
      .slice(0, 25);
  }, [allItems, query, scope]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, scope]);

  useEffect(() => {
    if (selectedIndex >= filteredItems.length && filteredItems.length > 0) {
      setSelectedIndex(filteredItems.length - 1);
    }
  }, [filteredItems.length, selectedIndex]);

  useEffect(() => {
    const el = itemRefs.current.get(selectedIndex);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const groupedSections = useMemo(() => {
    const order: PaletteItem['group'][] = [
      'AI Actions',
      'Projects',
      'Tasks',
      'Settings',
      'Workspaces',
    ];
    const groups: Array<{ label: PaletteItem['group']; entries: Array<{ item: PaletteItem; flatIndex: number }> }> = [];
    const map = new Map<PaletteItem['group'], Array<{ item: PaletteItem; flatIndex: number }>>();

    filteredItems.forEach((item, flatIndex) => {
      const list = map.get(item.group) || [];
      list.push({ item, flatIndex });
      map.set(item.group, list);
    });

    for (const label of order) {
      const entries = map.get(label);
      if (entries && entries.length > 0) {
        groups.push({ label, entries });
      }
    }
    return groups;
  }, [filteredItems]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredItems.length === 0) return;
      setSelectedIndex((prev) => (prev + 1) % filteredItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredItems.length === 0) return;
      setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % filteredItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredItems[selectedIndex];
      if (target) {
        target.onSelect();
      }
    }
  };

  return (
    <AnimatePresence>
      {commandPaletteOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={() => setCommandPaletteOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center px-3 sm:px-6 pt-[8vh] sm:pt-[12vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Global Command Palette"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl nexora-glass-elevated border border-cyan-400/35 shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
          >
            {/* Search Input Bar */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-800/80 bg-[#070B16]/85">
              <Search className="w-5 h-5 text-cyan-300 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Search projects, tasks, settings, or ask NEXORA AI..."
                aria-label="Command palette search"
                className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-white placeholder:text-slate-500 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear search query"
                  className="min-w-[32px] min-h-[32px] rounded-lg text-slate-400 hover:text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(false)}
                aria-label="Close command palette"
                className="min-w-[36px] min-h-[36px] px-2 rounded-lg border border-slate-700/80 text-xs font-mono text-slate-400 hover:text-white flex items-center justify-center shrink-0"
              >
                Esc
              </button>
            </div>

            {/* Scope Filter Tabs */}
            <div className="px-4 py-2 border-b border-slate-800/70 bg-[#070B16]/60 flex items-center gap-1.5 overflow-x-auto">
              {SCOPE_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setScope(tab.id);
                    inputRef.current?.focus();
                  }}
                  className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    scope === tab.id
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Results List */}
            <div className="flex-1 overflow-y-auto p-2 sm:p-3 space-y-4">
              {groupedSections.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-3">
                  <p className="text-sm text-slate-400">
                    No matching projects, tasks, or settings for "{query}".
                  </p>
                  {query.trim() && (
                    <button
                      type="button"
                      onClick={() => triggerAiAction(query.trim(), true)}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/25 text-xs font-medium inline-flex items-center gap-2"
                    >
                      <Bot className="w-4 h-4" />
                      Ask NEXORA AI instead
                    </button>
                  )}
                </div>
              ) : (
                groupedSections.map((section) => (
                  <div key={section.label} className="space-y-1">
                    <p className="px-3 py-1 text-xs font-medium text-slate-400">
                      {section.label}
                    </p>
                    <div className="space-y-1">
                      {section.entries.map(({ item, flatIndex }) => {
                        const isSelected = flatIndex === selectedIndex;
                        return (
                          <button
                            key={item.id}
                            ref={(el) => {
                              if (el) {
                                itemRefs.current.set(flatIndex, el);
                              } else {
                                itemRefs.current.delete(flatIndex);
                              }
                            }}
                            type="button"
                            onMouseEnter={() => setSelectedIndex(flatIndex)}
                            onClick={() => item.onSelect()}
                            className={`w-full min-h-[46px] px-3 py-2.5 rounded-xl text-left flex items-center justify-between gap-3 transition-colors ${
                              isSelected
                                ? 'bg-cyan-500/15 border border-cyan-400/40 text-white'
                                : 'border border-transparent hover:bg-slate-800/50 text-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span className="w-8 h-8 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center justify-center shrink-0">
                                {item.icon}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-white truncate">
                                  {item.title}
                                </p>
                                <p className="text-xs text-slate-400 truncate">
                                  {item.subtitle}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                              {item.priority && (
                                <PriorityBadge priority={item.priority} compact />
                              )}
                              <span className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-400">
                                {item.actionHint}
                                {isSelected ? (
                                  <CornerDownLeft className="w-3.5 h-3.5 text-cyan-300" />
                                ) : (
                                  <ArrowRight className="w-3.5 h-3.5 opacity-60" />
                                )}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer Hints */}
            <div className="px-4 py-2.5 border-t border-slate-800/80 bg-[#070B16]/90 flex items-center justify-between text-xs text-slate-400">
              <div className="flex items-center gap-4">
                <span className="hidden sm:inline font-mono">↑↓ Select</span>
                <span className="hidden sm:inline font-mono">↵ Execute</span>
                <span className="font-mono">Ctrl/⌘+K Toggle</span>
              </div>
              <span className="font-mono tabular-nums text-slate-500">
                {filteredItems.length} result{filteredItems.length === 1 ? '' : 's'}
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
