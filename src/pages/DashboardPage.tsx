import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  BatteryLow,
  Bot,
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Flame,
  FolderKanban,
  GripVertical,
  LayoutGrid,
  Move,
  Plus,
  RotateCcw,
  Target,
  Wind,
  Zap,
} from 'lucide-react';
import { useNexora } from '../context/NexoraContext';
import { PriorityBadge } from '../components/PriorityBadge';
import {
  seedStarterWorkspace,
  toggleHabitDate,
  toggleTaskStatus,
  updateUserWidgets,
  upsertDailyMood,
} from '../lib/nexoraDb';
import {
  DEFAULT_ENABLED_WIDGETS,
  FIELD_LIMITS,
  getLocalDateKey,
  MOOD_OPTIONS,
  MoodState,
  PriorityLevel,
  WIDGET_CATALOG,
  WidgetId,
} from '../types/nexora';

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export function DashboardPage() {
  const {
    firebaseUser,
    profile,
    dataLoading,
    projects,
    tasks,
    goals,
    habits,
    focusSessions,
    activities,
    moodLogs,
    setActivePage,
    showToast,
  } = useNexora();

  const [now, setNow] = useState(() => new Date());
  const [quickPrompt, setQuickPrompt] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [moodNoteDraft, setMoodNoteDraft] = useState('');
  const [savingMood, setSavingMood] = useState(false);

  const [rearrangeMode, setRearrangeMode] = useState(false);
  const [localGridOrder, setLocalGridOrder] = useState<WidgetId[] | null>(null);
  const [draggingId, setDraggingId] = useState<WidgetId | null>(null);
  const [dragOverId, setDragOverId] = useState<WidgetId | null>(null);
  const dragSourceRef = useRef<WidgetId | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setLocalGridOrder(null);
  }, [profile?.widgetOrder, profile?.enabledWidgets]);

  const todayKey = getLocalDateKey(now);

  const todayMood = useMemo(
    () => moodLogs.find((m) => m.dateKey === todayKey) || null,
    [moodLogs, todayKey]
  );

  useEffect(() => {
    setMoodNoteDraft(todayMood?.note || '');
  }, [todayMood?.dateKey, todayMood?.note]);

  const timeString = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const dateString = now.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const greeting = useMemo(() => {
    const h = now.getHours();
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  }, [now]);

  const focusMinutesToday = useMemo(
    () =>
      focusSessions
        .filter((s) => s.dateKey === todayKey)
        .reduce((sum, s) => sum + s.durationMinutes, 0),
    [focusSessions, todayKey]
  );

  const focusTarget = profile?.dailyFocusTargetMinutes || 120;
  const focusProgressPct = Math.min(100, Math.round((focusMinutesToday / focusTarget) * 100));

  const openTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.status !== 'done')
        .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]),
    [tasks]
  );

  const completedTasksCount = useMemo(
    () => tasks.filter((t) => t.status === 'done').length,
    [tasks]
  );

  const enabledWidgets = useMemo<WidgetId[]>(() => {
    const base = profile?.enabledWidgets?.length
      ? [...profile.enabledWidgets]
      : [...DEFAULT_ENABLED_WIDGETS];
    const hasSeenMoodWidget = profile?.widgetOrder?.includes('mood_pulse') ?? true;
    if (profile && !hasSeenMoodWidget && !base.includes('mood_pulse')) {
      base.push('mood_pulse');
    }
    return base;
  }, [profile]);

  const widgetOrder = useMemo<WidgetId[]>(() => {
    const base = profile?.widgetOrder?.length
      ? [...profile.widgetOrder]
      : [...DEFAULT_ENABLED_WIDGETS];
    if (profile && !base.includes('mood_pulse')) {
      base.splice(Math.min(3, base.length), 0, 'mood_pulse');
    }
    return base;
  }, [profile]);

  const orderedActiveWidgets: WidgetId[] = useMemo(() => {
    const enabledSet = new Set(enabledWidgets);
    const ordered = widgetOrder.filter((id) => enabledSet.has(id));
    for (const id of enabledWidgets) {
      if (!ordered.includes(id)) ordered.push(id);
    }
    return ordered;
  }, [enabledWidgets, widgetOrder]);

  const baseGridWidgets = useMemo<WidgetId[]>(
    () => orderedActiveWidgets.filter((id) => id !== 'clock_command'),
    [orderedActiveWidgets]
  );

  const gridWidgets = useMemo<WidgetId[]>(() => {
    if (!localGridOrder) return baseGridWidgets;
    const activeSet = new Set<WidgetId>(baseGridWidgets);
    const next = localGridOrder.filter((id) => activeSet.has(id));
    for (const id of baseGridWidgets) {
      if (!next.includes(id)) next.push(id);
    }
    return next;
  }, [baseGridWidgets, localGridOrder]);

  const mergeFullWidgetOrder = (nextGridOrder: WidgetId[]): WidgetId[] => {
    const storedOrder = profile?.widgetOrder?.length
      ? profile.widgetOrder
      : WIDGET_CATALOG.map((w) => w.id);
    const result: WidgetId[] = [];
    if (storedOrder.includes('clock_command')) {
      result.push('clock_command');
    }
    for (const id of nextGridOrder) {
      if (!result.includes(id)) result.push(id);
    }
    for (const id of storedOrder) {
      if (!result.includes(id)) result.push(id);
    }
    for (const item of WIDGET_CATALOG) {
      if (!result.includes(item.id)) result.push(item.id);
    }
    return result.slice(0, 12);
  };

  const persistGridOrder = async (nextGridOrder: WidgetId[]) => {
    if (!firebaseUser) return;
    setLocalGridOrder(nextGridOrder);
    const fullOrder = mergeFullWidgetOrder(nextGridOrder);
    await updateUserWidgets(firebaseUser.uid, enabledWidgets, fullOrder);
    showToast('Dashboard layout saved.');
  };

  const handleMoveWidget = (widgetId: WidgetId, direction: -1 | 1) => {
    const idx = gridWidgets.indexOf(widgetId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= gridWidgets.length) return;
    const nextOrder = [...gridWidgets];
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(targetIdx, 0, moved);
    void persistGridOrder(nextOrder);
  };

  const handleResetWidgetOrder = async () => {
    if (!firebaseUser) return;
    const defaultGrid = DEFAULT_ENABLED_WIDGETS.filter(
      (id) => id !== 'clock_command' && enabledWidgets.includes(id)
    );
    const remainingGrid = gridWidgets.filter((id) => !defaultGrid.includes(id));
    const nextGrid = [...defaultGrid, ...remainingGrid];
    setLocalGridOrder(nextGrid);
    const fullOrder = mergeFullWidgetOrder(nextGrid);
    await updateUserWidgets(firebaseUser.uid, enabledWidgets, fullOrder);
    showToast('Default widget order restored.');
  };

  const handleWidgetDragStart = (e: React.DragEvent<HTMLElement>, widgetId: WidgetId) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select')) {
      e.preventDefault();
      return;
    }
    dragSourceRef.current = widgetId;
    setDraggingId(widgetId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', widgetId);
  };

  const handleWidgetDragOver = (e: React.DragEvent<HTMLElement>, widgetId: WidgetId) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const sourceId = dragSourceRef.current;
    if (sourceId && sourceId !== widgetId && dragOverId !== widgetId) {
      setDragOverId(widgetId);
    }
  };

  const handleWidgetDragEnter = (e: React.DragEvent<HTMLElement>, widgetId: WidgetId) => {
    e.preventDefault();
    if (dragSourceRef.current && dragSourceRef.current !== widgetId) {
      setDragOverId(widgetId);
    }
  };

  const handleWidgetDragLeave = (e: React.DragEvent<HTMLElement>, widgetId: WidgetId) => {
    const related = e.relatedTarget as Node | null;
    if (!related || !e.currentTarget.contains(related)) {
      setDragOverId((prev) => (prev === widgetId ? null : prev));
    }
  };

  const handleWidgetDrop = (e: React.DragEvent<HTMLElement>, targetId: WidgetId) => {
    e.preventDefault();
    const fallbackId = e.dataTransfer.getData('text/plain') as WidgetId;
    const sourceId = dragSourceRef.current || fallbackId;
    dragSourceRef.current = null;
    setDraggingId(null);
    setDragOverId(null);

    if (!sourceId || sourceId === targetId) return;
    const fromIndex = gridWidgets.indexOf(sourceId);
    const toIndex = gridWidgets.indexOf(targetId);
    if (fromIndex < 0 || toIndex < 0) return;

    const nextOrder = [...gridWidgets];
    const [moved] = nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, moved);
    void persistGridOrder(nextOrder);
  };

  const handleWidgetDragEnd = () => {
    dragSourceRef.current = null;
    setDraggingId(null);
    setDragOverId(null);
  };

  const handleGripKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, widgetId: WidgetId) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      handleMoveWidget(widgetId, -1);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      handleMoveWidget(widgetId, 1);
    }
  };

  const handleToggleTask = async (taskId: string) => {
    if (!firebaseUser) return;
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextStatus = target.status === 'done' ? 'todo' : 'done';
    await toggleTaskStatus(firebaseUser.uid, target, nextStatus);
    showToast(nextStatus === 'done' ? 'Task completed.' : 'Task reopened.');
  };

  const handleToggleHabitToday = async (habitId: string) => {
    if (!firebaseUser) return;
    const habit = habits.find((h) => h.id === habitId);
    if (!habit) return;
    await toggleHabitDate(
      firebaseUser.uid,
      habit.id,
      habit.title,
      habit.completedDates,
      todayKey
    );
  };

  const handleSeedStarter = async () => {
    if (!firebaseUser) return;
    setSeeding(true);
    try {
      await seedStarterWorkspace(firebaseUser.uid);
      showToast('Starter workspace added.');
    } finally {
      setSeeding(false);
    }
  };

  const handleLogMood = async (mood: MoodState, customNote?: string) => {
    if (!firebaseUser || savingMood) return;
    setSavingMood(true);
    try {
      await upsertDailyMood(
        firebaseUser.uid,
        todayKey,
        {
          mood,
          note: customNote !== undefined ? customNote : moodNoteDraft,
        },
        Boolean(todayMood)
      );
      const option = MOOD_OPTIONS.find((m) => m.id === mood);
      showToast(`Mental state logged: ${option?.label || mood}.`);
    } finally {
      setSavingMood(false);
    }
  };

  if (dataLoading) {
    return (
      <div className="space-y-6">
        <div className="h-36 rounded-3xl nexora-glass animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-56 rounded-2xl nexora-glass animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const isEmptyWorkspace =
    projects.length === 0 &&
    tasks.length === 0 &&
    goals.length === 0 &&
    habits.length === 0 &&
    focusSessions.length === 0;

  const renderWidgetShell = (
    widgetId: WidgetId,
    index: number,
    title: string,
    headerAction: React.ReactNode,
    body: React.ReactNode,
    footer?: React.ReactNode,
    titleIcon?: React.ReactNode
  ) => {
    const isDragging = draggingId === widgetId;
    const isDropTarget = dragOverId === widgetId && draggingId !== null && draggingId !== widgetId;
    const canMovePrev = index > 0;
    const canMoveNext = index < gridWidgets.length - 1;

    return (
      <motion.div
        key={widgetId}
        layout
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="h-full"
      >
        <section
          draggable
          onDragStart={(e) => handleWidgetDragStart(e, widgetId)}
          onDragOver={(e) => handleWidgetDragOver(e, widgetId)}
          onDragEnter={(e) => handleWidgetDragEnter(e, widgetId)}
          onDragLeave={(e) => handleWidgetDragLeave(e, widgetId)}
          onDrop={(e) => handleWidgetDrop(e, widgetId)}
          onDragEnd={handleWidgetDragEnd}
          aria-grabbed={isDragging}
          className={`group h-full nexora-glass rounded-2xl p-5 flex flex-col justify-between gap-4 transition-[transform,opacity,border-color,box-shadow] duration-150 ${
            isDragging
              ? 'opacity-45 scale-[0.98] border-cyan-400/60'
              : isDropTarget
                ? 'border-cyan-400 ring-2 ring-cyan-400/45 shadow-[0_0_28px_-8px_rgba(34,211,238,0.45)] scale-[1.01]'
                : rearrangeMode
                  ? 'border-cyan-400/30 hover:border-cyan-400/60'
                  : 'hover:border-slate-600/70'
          }`}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onKeyDown={(e) => handleGripKeyDown(e, widgetId)}
                  aria-label={`Drag or use arrow keys to reorder ${title}`}
                  title="Drag to reorder or use arrow keys"
                  className="p-1 -ml-1 rounded-lg text-slate-500 hover:text-cyan-300 hover:bg-slate-800/70 cursor-grab active:cursor-grabbing transition-colors shrink-0 focus:outline-none focus:ring-1 focus:ring-cyan-400"
                >
                  <GripVertical className="w-4 h-4" />
                </button>
                {titleIcon}
                <h3 className="text-base font-semibold text-white truncate">{title}</h3>
              </div>

              {isDropTarget ? (
                <span className="text-[11px] font-medium text-cyan-300 shrink-0">
                  Drop here
                </span>
              ) : (
                <div className="shrink-0">{headerAction}</div>
              )}
            </div>

            {body}
          </div>

          {(footer || rearrangeMode) && (
            <div className="space-y-2.5">
              {footer}
              {rearrangeMode && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    Slot {index + 1} of {gridWidgets.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canMovePrev}
                      onClick={() => handleMoveWidget(widgetId, -1)}
                      aria-label={`Move ${title} earlier`}
                      className="min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px] rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-300 hover:text-cyan-200 hover:border-cyan-400/50 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveNext}
                      onClick={() => handleMoveWidget(widgetId, 1)}
                      aria-label={`Move ${title} later`}
                      className="min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px] rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-300 hover:text-cyan-200 hover:border-cyan-400/50 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </motion.div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Hero Chrono Command Header */}
      {orderedActiveWidgets.includes('clock_command') && (
        <section className="nexora-glass-elevated rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-cyan-300">
              {dateString}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              {greeting}, {profile?.displayName || 'Operator'}
            </h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-slate-400">
              <span className="font-mono tabular-nums">{openTasks.length} open tasks</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{completedTasksCount} completed</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {projects.filter((p) => p.status === 'active').length} active projects
              </span>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-6">
            <div className="space-y-0.5">
              <p className="text-xs text-slate-400">Local Time</p>
              <p className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums text-white tracking-tight">
                {timeString}
              </p>
            </div>

            <div className="h-10 w-px bg-slate-800 hidden sm:block" />

            <div className="flex items-center gap-3.5">
              <svg className="w-14 h-14 -rotate-90 shrink-0" viewBox="0 0 56 56">
                <circle
                  cx="28"
                  cy="28"
                  r="23"
                  fill="none"
                  stroke="rgba(148,163,184,0.16)"
                  strokeWidth="5"
                />
                <circle
                  cx="28"
                  cy="28"
                  r="23"
                  fill="none"
                  stroke="#22D3EE"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 23}
                  strokeDashoffset={2 * Math.PI * 23 * (1 - focusProgressPct / 100)}
                  className="transition-all duration-300"
                />
              </svg>
              <div>
                <p className="text-xs text-slate-400">Focus Target</p>
                <p className="text-sm font-mono font-semibold tabular-nums text-white">
                  {focusMinutesToday} / {focusTarget}m
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Action strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActivePage('tasks')}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/25 text-xs sm:text-sm font-medium transition-colors flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Add Task or Project
          </button>
          <button
            type="button"
            onClick={() => setActivePage('focus')}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-700/80 text-slate-200 hover:border-purple-400/50 text-xs sm:text-sm font-medium transition-colors flex items-center gap-2"
          >
            <Clock className="w-4 h-4 text-purple-400" />
            Start Focus Block
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {gridWidgets.length > 1 && (
            <button
              type="button"
              onClick={() => setRearrangeMode((prev) => !prev)}
              aria-pressed={rearrangeMode}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors flex items-center gap-1.5 ${
                rearrangeMode
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              <Move className="w-4 h-4" />
              {rearrangeMode ? 'Done Arranging' : 'Rearrange Layout'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setActivePage('widgets')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm text-slate-400 hover:text-white transition-colors flex items-center gap-1.5"
          >
            <LayoutGrid className="w-4 h-4" />
            Customize Widgets
          </button>
        </div>
      </div>

      {rearrangeMode && gridWidgets.length > 1 && (
        <div className="nexora-glass rounded-2xl px-4 py-3 border-cyan-400/30 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-slate-300">
            Drag any widget card onto another slot to swap positions, or use the slot arrows on touch and keyboard devices.
          </p>
          <button
            type="button"
            onClick={() => void handleResetWidgetOrder()}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-700 text-xs text-slate-300 hover:text-white hover:border-cyan-400/50 flex items-center gap-1.5 transition-colors shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Order
          </button>
        </div>
      )}

      {isEmptyWorkspace && (
        <section className="nexora-glass rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-white">Your workspace is currently empty</h3>
            <p className="text-sm text-slate-400">
              Create your first project and tasks, or load a starter template to populate your command grid.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedStarter()}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-500 text-slate-950 text-sm font-semibold hover:bg-cyan-400 disabled:opacity-60 transition-colors shrink-0"
          >
            {seeding ? 'Initializing...' : 'Load Starter Workspace'}
          </button>
        </section>
      )}

      {/* Draggable Modular Widget Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {gridWidgets.map((widgetId, index) => {
          if (widgetId === 'priority_tasks') {
            const topTasks = openTasks.slice(0, 5);
            return renderWidgetShell(
              widgetId,
              index,
              'Priority Queue',
              <button
                type="button"
                onClick={() => setActivePage('tasks')}
                className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
              >
                Manage <ArrowUpRight className="w-3.5 h-3.5" />
              </button>,
              topTasks.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <p className="text-sm text-slate-400">No open tasks in queue.</p>
                  <button
                    type="button"
                    onClick={() => setActivePage('tasks')}
                    className="text-xs font-medium text-cyan-300 hover:underline"
                  >
                    Create a task
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-800/70">
                  {topTasks.map((task) => (
                    <li key={task.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleTask(task.id)}
                        aria-label={`Mark ${task.title} complete`}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-cyan-300 transition-colors shrink-0"
                      >
                        <Circle className="w-4 h-4" />
                      </button>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm text-slate-100 truncate">{task.title}</p>
                          <PriorityBadge priority={task.priority} compact />
                        </div>
                        <p className="text-xs text-slate-400 font-mono tabular-nums">
                          {task.estimatedMinutes}m
                          {task.dueDate ? ` · ${task.dueDate}` : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )
            );
          }

          if (widgetId === 'focus_pulse') {
            const todaySessions = focusSessions.filter((s) => s.dateKey === todayKey);
            return renderWidgetShell(
              widgetId,
              index,
              'Focus Velocity',
              <button
                type="button"
                onClick={() => setActivePage('focus')}
                className="text-xs text-purple-300 hover:text-purple-200 flex items-center gap-1"
              >
                Timer <ArrowUpRight className="w-3.5 h-3.5" />
              </button>,
              <>
                <div className="flex items-baseline justify-between">
                  <div>
                    <p className="text-3xl font-bold font-mono tabular-nums text-white">
                      {focusMinutesToday}m
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Logged today across {todaySessions.length} session{todaySessions.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <span className="text-sm font-mono tabular-nums text-cyan-300">
                    {focusProgressPct}%
                  </span>
                </div>

                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 transition-all duration-300"
                    style={{ width: `${focusProgressPct}%` }}
                  />
                </div>
              </>,
              <button
                type="button"
                onClick={() => setActivePage('focus')}
                className="w-full min-h-[42px] rounded-xl bg-purple-500/15 border border-purple-400/30 text-purple-200 hover:bg-purple-500/25 text-xs font-semibold transition-colors"
              >
                Open Focus Session
              </button>
            );
          }

          if (widgetId === 'mood_pulse') {
            const moodIcons: Record<MoodState, React.ReactNode> = {
              energized: <Zap className="w-4 h-4" />,
              focused: <Brain className="w-4 h-4" />,
              calm: <Wind className="w-4 h-4" />,
              tired: <BatteryLow className="w-4 h-4" />,
              stressed: <AlertTriangle className="w-4 h-4" />,
            };
            const moodColors: Record<MoodState, string> = {
              energized: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200',
              focused: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200',
              calm: 'bg-blue-500/20 border-blue-400/50 text-blue-200',
              tired: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
              stressed: 'bg-rose-500/20 border-rose-400/50 text-rose-200',
            };
            const recentDays = Array.from({ length: 7 }, (_, idx) => {
              const d = new Date(now);
              d.setDate(d.getDate() - (6 - idx));
              const key = getLocalDateKey(d);
              const entry = moodLogs.find((m) => m.dateKey === key);
              return {
                key,
                label: d.toLocaleDateString([], { weekday: 'narrow' }),
                entry,
              };
            });
            const currentOption = todayMood
              ? MOOD_OPTIONS.find((m) => m.id === todayMood.mood)
              : null;

            return renderWidgetShell(
              widgetId,
              index,
              'Daily Mood Pulse',
              <button
                type="button"
                onClick={() => setActivePage('analytics')}
                className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
              >
                Trends <ArrowUpRight className="w-3.5 h-3.5" />
              </button>,
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">
                    {currentOption
                      ? `Today: ${currentOption.label}`
                      : 'How is your mental state today?'}
                  </span>
                  {currentOption && (
                    <span className="font-mono tabular-nums text-cyan-300">
                      {currentOption.score}/5
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {MOOD_OPTIONS.map((opt) => {
                    const active = todayMood?.mood === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={savingMood}
                        onClick={() => void handleLogMood(opt.id)}
                        aria-pressed={active}
                        className={`min-h-[54px] px-1 py-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors ${
                          active
                            ? moodColors[opt.id]
                            : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                        }`}
                      >
                        {moodIcons[opt.id]}
                        <span className="text-[11px] font-medium truncate max-w-full">
                          {opt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-1">
                  {recentDays.map((day) => {
                    const score = day.entry?.score || 0;
                    const barHeight = score > 0 ? `${score * 5}px` : '4px';
                    const barTone =
                      score >= 4
                        ? 'bg-cyan-400'
                        : score === 3
                          ? 'bg-blue-400'
                          : score > 0
                            ? 'bg-amber-400'
                            : 'bg-slate-800';
                    return (
                      <div key={day.key} className="flex-1 flex flex-col items-center gap-1">
                        <div className="h-7 flex items-end justify-center w-full">
                          <span
                            className={`w-2.5 rounded-sm transition-all ${barTone}`}
                            style={{ height: barHeight }}
                            title={
                              day.entry
                                ? `${day.key}: ${day.entry.mood} (${day.entry.score}/5)`
                                : `${day.key}: No entry`
                            }
                          />
                        </div>
                        <span className="text-[10px] font-mono text-slate-500">{day.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>,
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleLogMood(todayMood?.mood || 'focused', moodNoteDraft);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  draggable
                  onDragStart={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  maxLength={FIELD_LIMITS.moodNoteMax}
                  value={moodNoteDraft}
                  onChange={(e) => setMoodNoteDraft(e.target.value)}
                  placeholder="Optional reflection note..."
                  className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-slate-950/70 border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  disabled={savingMood || (!todayMood && !moodNoteDraft.trim())}
                  className="min-h-[40px] px-3.5 rounded-xl bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-45 text-xs font-medium transition-colors shrink-0"
                >
                  Save
                </button>
              </form>
            );
          }

          if (widgetId === 'habits_streak') {
            return renderWidgetShell(
              widgetId,
              index,
              'Habit Matrix',
              <button
                type="button"
                onClick={() => setActivePage('goals')}
                className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
              >
                View All <ArrowUpRight className="w-3.5 h-3.5" />
              </button>,
              habits.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <p className="text-sm text-slate-400">No habits tracked yet.</p>
                  <button
                    type="button"
                    onClick={() => setActivePage('goals')}
                    className="text-xs font-medium text-cyan-300 hover:underline"
                  >
                    Create a daily habit
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-800/70">
                  {habits.slice(0, 4).map((habit) => {
                    const doneToday = habit.completedDates.includes(todayKey);
                    return (
                      <li key={habit.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => void handleToggleHabitToday(habit.id)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <span
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                              doneToday
                                ? 'bg-cyan-500 border-cyan-400 text-slate-950'
                                : 'border-slate-700 text-transparent hover:border-cyan-400/60'
                            }`}
                          >
                            <Check className="w-4 h-4" />
                          </span>
                          <span className={`text-sm truncate ${doneToday ? 'text-slate-300 line-through' : 'text-slate-100'}`}>
                            {habit.title}
                          </span>
                        </button>
                        <span className="text-xs font-mono tabular-nums text-amber-300 flex items-center gap-1 shrink-0">
                          <Flame className="w-3.5 h-3.5" />
                          {habit.streak}d
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )
            );
          }

          if (widgetId === 'goals_progress') {
            return renderWidgetShell(
              widgetId,
              index,
              'Milestone Tracker',
              <button
                type="button"
                onClick={() => setActivePage('goals')}
                className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
              >
                Goals <ArrowUpRight className="w-3.5 h-3.5" />
              </button>,
              goals.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <Target className="w-6 h-6 text-slate-600 mx-auto" />
                  <p className="text-sm text-slate-400">No active goals defined.</p>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {goals.slice(0, 3).map((goal) => {
                    const pct = Math.min(
                      100,
                      Math.round((goal.currentValue / Math.max(1, goal.targetValue)) * 100)
                    );
                    return (
                      <div key={goal.id} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-200 font-medium truncate">{goal.title}</span>
                          <span className="font-mono tabular-nums text-slate-400 shrink-0">
                            {goal.currentValue}/{goal.targetValue} {goal.unit}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            );
          }

          if (widgetId === 'project_radar') {
            const activeProjects = projects.filter((p) => p.status === 'active').slice(0, 4);
            return renderWidgetShell(
              widgetId,
              index,
              'Active Projects',
              <button
                type="button"
                onClick={() => setActivePage('tasks')}
                className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
              >
                Projects <ArrowUpRight className="w-3.5 h-3.5" />
              </button>,
              activeProjects.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <FolderKanban className="w-6 h-6 text-slate-600 mx-auto" />
                  <p className="text-sm text-slate-400">No active projects yet.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {activeProjects.map((proj) => {
                    const projTasks = tasks.filter((t) => t.projectId === proj.id);
                    const done = projTasks.filter((t) => t.status === 'done').length;
                    return (
                      <div key={proj.id} className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-800/60 last:border-0">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">{proj.title}</p>
                          <p className="text-xs text-slate-400">
                            {proj.priority} priority{proj.dueDate ? ` · due ${proj.dueDate}` : ''}
                          </p>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-cyan-300 shrink-0">
                          {done}/{projTasks.length}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )
            );
          }

          if (widgetId === 'ai_briefing') {
            return renderWidgetShell(
              widgetId,
              index,
              'NEXORA AI',
              <button
                type="button"
                onClick={() => setActivePage('assistant')}
                className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
              >
                Full Chat <ArrowUpRight className="w-3.5 h-3.5" />
              </button>,
              <p className="text-xs text-slate-400 leading-relaxed">
                Ask your assistant to prioritize today’s queue, break down a project, or analyze your focus rhythm.
              </p>,
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (quickPrompt.trim()) {
                    sessionStorage.setItem('nexora_draft_prompt', quickPrompt.trim());
                  }
                  setActivePage('assistant');
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  draggable
                  onDragStart={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  value={quickPrompt}
                  onChange={(e) => setQuickPrompt(e.target.value)}
                  placeholder="Plan my next 2 hours..."
                  className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl bg-slate-950/70 border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors shrink-0"
                >
                  Ask
                </button>
              </form>,
              <Bot className="w-4 h-4 text-cyan-300 shrink-0" />
            );
          }

          if (widgetId === 'activity_stream') {
            return renderWidgetShell(
              widgetId,
              index,
              'Command Stream',
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {activities.length} recent
              </span>,
              activities.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">
                  Your recent workspace actions will appear here.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {activities.slice(0, 5).map((item) => (
                    <li key={item.id} className="text-xs flex items-start justify-between gap-3">
                      <span className="text-slate-200 leading-relaxed">{item.action}</span>
                      <span className="text-slate-500 font-mono shrink-0">
                        {item.createdAt
                          ? item.createdAt.toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )
            );
          }

          return null;
        })}
      </div>
    </div>
  );
}
