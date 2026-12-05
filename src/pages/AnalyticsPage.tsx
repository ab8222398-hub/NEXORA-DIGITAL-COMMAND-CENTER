import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useNexora } from '../context/NexoraContext';
import { getLocalDateKey, MOOD_OPTIONS, MoodState } from '../types/nexora';

export function AnalyticsPage() {
  const {
    tasks,
    projects,
    goals,
    habits,
    focusSessions,
    moodLogs,
    dataLoading,
    setActivePage,
  } = useNexora();
  const [rangeDays, setRangeDays] = useState<7 | 14>(7);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const moodByDate = useMemo(
    () => new Map(moodLogs.map((entry) => [entry.dateKey, entry])),
    [moodLogs]
  );

  const dailyMetrics = useMemo(() => {
    const result: Array<{
      dateKey: string;
      shortLabel: string;
      focusMinutes: number;
      tasksCompleted: number;
      moodScore: number | null;
      moodLabel: string | null;
      moodState: MoodState | null;
      moodNote: string;
    }> = [];

    for (let i = rangeDays - 1; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = getLocalDateKey(d);
      const focusMinutes = focusSessions
        .filter((s) => s.dateKey === key)
        .reduce((sum, s) => sum + s.durationMinutes, 0);
      const tasksCompleted = tasks.filter(
        (t) => t.status === 'done' && t.completedAt.slice(0, 10) === key
      ).length;
      const moodEntry = moodByDate.get(key);
      const moodOpt = moodEntry
        ? MOOD_OPTIONS.find((m) => m.id === moodEntry.mood)
        : undefined;

      result.push({
        dateKey: key,
        shortLabel: d.toLocaleDateString([], { month: 'short', day: 'numeric' }),
        focusMinutes,
        tasksCompleted,
        moodScore: moodEntry ? moodEntry.score : null,
        moodLabel: moodOpt ? moodOpt.label : null,
        moodState: moodEntry ? moodEntry.mood : null,
        moodNote: moodEntry?.note || '',
      });
    }
    return result;
  }, [focusSessions, tasks, moodByDate, rangeDays]);

  const totalFocusMinutes = useMemo(
    () => focusSessions.reduce((sum, s) => sum + s.durationMinutes, 0),
    [focusSessions]
  );

  const completedTasks = useMemo(
    () => tasks.filter((t) => t.status === 'done').length,
    [tasks]
  );

  const completionRate =
    tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0;

  const avgHabitConsistency = useMemo(() => {
    if (habits.length === 0) return 0;
    const recentKeys = new Set<string>();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      recentKeys.add(getLocalDateKey(d));
    }
    let ratioSum = 0;
    for (const h of habits) {
      const hits = h.completedDates.filter((d) => recentKeys.has(d)).length;
      ratioSum += Math.min(1, hits / Math.max(1, h.targetPerWeek));
    }
    return Math.round((ratioSum / habits.length) * 100);
  }, [habits]);

  const moodSummary = useMemo(() => {
    const entriesInRange = dailyMetrics.filter((d) => d.moodScore !== null);
    const avgScore =
      entriesInRange.length > 0
        ? (
            entriesInRange.reduce((sum, d) => sum + (d.moodScore || 0), 0) /
            entriesInRange.length
          ).toFixed(1)
        : null;

    const byMood = MOOD_OPTIONS.map((opt) => {
      const matchingLogs = moodLogs.filter((m) => m.mood === opt.id);
      if (matchingLogs.length === 0) {
        return {
          ...opt,
          daysCount: 0,
          avgFocusMinutes: 0,
          avgTasksCompleted: 0,
        };
      }
      let focusSum = 0;
      let taskSum = 0;
      for (const log of matchingLogs) {
        focusSum += focusSessions
          .filter((s) => s.dateKey === log.dateKey)
          .reduce((sum, s) => sum + s.durationMinutes, 0);
        taskSum += tasks.filter(
          (t) => t.status === 'done' && t.completedAt.slice(0, 10) === log.dateKey
        ).length;
      }
      return {
        ...opt,
        daysCount: matchingLogs.length,
        avgFocusMinutes: Math.round(focusSum / matchingLogs.length),
        avgTasksCompleted: Number((taskSum / matchingLogs.length).toFixed(1)),
      };
    }).filter((item) => item.daysCount > 0);

    return {
      entriesInRangeCount: entriesInRange.length,
      avgScore,
      byMood,
    };
  }, [dailyMetrics, moodLogs, focusSessions, tasks]);

  const statusBreakdown = useMemo(
    () => [
      { label: 'To Do', count: tasks.filter((t) => t.status === 'todo').length, color: '#38BDF8' },
      {
        label: 'In Progress',
        count: tasks.filter((t) => t.status === 'in_progress').length,
        color: '#A855F7',
      },
      { label: 'Done', count: completedTasks, color: '#22D3EE' },
    ],
    [tasks, completedTasks]
  );

  const maxFocusInChart = Math.max(
    60,
    ...dailyMetrics.map((d) => d.focusMinutes)
  );

  const maxMoodAvgFocus = Math.max(
    60,
    ...moodSummary.byMood.map((m) => m.avgFocusMinutes)
  );

  if (dataLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl nexora-glass animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-2xl nexora-glass animate-pulse" />
      </div>
    );
  }

  const hasAnyData =
    tasks.length > 0 ||
    focusSessions.length > 0 ||
    goals.length > 0 ||
    habits.length > 0 ||
    moodLogs.length > 0;

  if (!hasAnyData) {
    return (
      <div className="nexora-glass rounded-3xl p-10 text-center space-y-4 max-w-xl mx-auto my-8">
        <BarChart3 className="w-8 h-8 text-cyan-300 mx-auto" />
        <h2 className="text-xl font-semibold text-white">No Analytics Recorded Yet</h2>
        <p className="text-sm text-slate-400 leading-relaxed">
          Analytics charts compute directly from your saved tasks, habits, focus sessions, and daily mood check-ins.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => setActivePage('tasks')}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
          >
            Add First Task
          </button>
          <button
            type="button"
            onClick={() => setActivePage('focus')}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-700 text-slate-200 text-xs font-medium"
          >
            Start Focus Session
          </button>
        </div>
      </div>
    );
  }

  const activeHover = hoveredIdx !== null ? dailyMetrics[hoveredIdx] : null;
  const hasMoodOverlay = dailyMetrics.some((d) => d.moodScore !== null);

  const moodChartPoints = dailyMetrics
    .map((d, idx) => {
      if (d.moodScore === null) return null;
      const slotWidth = 615 / dailyMetrics.length;
      const cx = 48 + idx * slotWidth + slotWidth / 2;
      const cy = 180 - ((d.moodScore - 1) / 4) * 135 - 5;
      return { cx, cy, score: d.moodScore, label: d.moodLabel, idx };
    })
    .filter((pt): pt is { cx: number; cy: number; score: number; label: string | null; idx: number } => Boolean(pt));

  const moodPolylinePoints = moodChartPoints.map((p) => `${p.cx},${p.cy}`).join(' ');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold text-white">Productivity Analytics</h2>
          <p className="text-sm text-slate-400">
            Interactive metrics computed from your stored focus sessions, tasks, habits, and daily mood logs.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-slate-800 w-fit">
          {([7, 14] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => {
                setRangeDays(days);
                setHoveredIdx(null);
              }}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                rangeDays === days
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {days} Days
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="nexora-glass rounded-2xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Total Focus Logged</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-white">
            {totalFocusMinutes}m
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {focusSessions.length} sessions
          </p>
        </div>

        <div className="nexora-glass rounded-2xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Task Completion</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-cyan-300">
            {completionRate}%
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {completedTasks} of {tasks.length} tasks
          </p>
        </div>

        <div className="nexora-glass rounded-2xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Habit Consistency (7d)</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-purple-300">
            {avgHabitConsistency}%
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {habits.length} tracked habits
          </p>
        </div>

        <div className="nexora-glass rounded-2xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Mental State ({rangeDays}d avg)</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-emerald-300">
            {moodSummary.avgScore ? `${moodSummary.avgScore}/5` : '—'}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {moodSummary.entriesInRangeCount} check-in{moodSummary.entriesInRangeCount === 1 ? '' : 's'} · {projects.filter((p) => p.status === 'active').length} active proj
          </p>
        </div>
      </div>

      {/* Interactive Focus, Tasks & Mood Overlay Chart */}
      <section className="nexora-glass rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-white">
              Focus Minutes, Completed Tasks & Mental State ({rangeDays}d)
            </h3>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 mt-1">
              <span>Cyan bars: Focus minutes</span>
              <span aria-hidden="true">·</span>
              <span>Purple dots: Tasks done</span>
              <span aria-hidden="true">·</span>
              <span>Amber line: Mood score (1–5)</span>
            </div>
          </div>
          {activeHover && (
            <div className="text-xs font-mono tabular-nums text-cyan-200 bg-cyan-500/10 border border-cyan-400/30 rounded-xl px-3 py-1.5">
              {activeHover.shortLabel}: {activeHover.focusMinutes}m focus ·{' '}
              {activeHover.tasksCompleted} tasks
              {activeHover.moodLabel ? ` · ${activeHover.moodLabel} (${activeHover.moodScore}/5)` : ''}
            </div>
          )}
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox="0 0 700 220"
            className="w-full min-w-[460px] h-56"
            role="img"
            aria-label="Daily focus minutes, completed tasks, and mood score chart"
          >
            <defs>
              <linearGradient id="nexoraBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.35" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((step) => {
              const y = 180 - step * 145;
              const val = Math.round(maxFocusInChart * step);
              const moodScaleVal = Math.round(1 + step * 4);
              return (
                <g key={step}>
                  <line
                    x1="40"
                    y1={y}
                    x2="665"
                    y2={y}
                    stroke="rgba(148,163,184,0.12)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x="34"
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-500 text-[10px] font-mono"
                  >
                    {val}m
                  </text>
                  {hasMoodOverlay && (
                    <text
                      x="674"
                      y={y + 4}
                      textAnchor="start"
                      className="fill-amber-300/70 text-[10px] font-mono"
                    >
                      {moodScaleVal}
                    </text>
                  )}
                </g>
              );
            })}

            {dailyMetrics.map((d, idx) => {
              const slotWidth = 615 / dailyMetrics.length;
              const barWidth = Math.min(34, slotWidth * 0.56);
              const x = 48 + idx * slotWidth + (slotWidth - barWidth) / 2;
              const barHeight = Math.max(
                d.focusMinutes > 0 ? 6 : 2,
                (d.focusMinutes / maxFocusInChart) * 145
              );
              const y = 180 - barHeight;
              const isHovered = hoveredIdx === idx;

              return (
                <g
                  key={d.dateKey}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => setHoveredIdx(idx)}
                  className="cursor-pointer"
                >
                  <rect
                    x={48 + idx * slotWidth}
                    y={20}
                    width={slotWidth}
                    height={170}
                    fill="transparent"
                  />
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={barHeight}
                    rx={6}
                    fill={d.focusMinutes > 0 ? 'url(#nexoraBarGrad)' : 'rgba(148,163,184,0.14)'}
                    opacity={hoveredIdx === null || isHovered ? 1 : 0.45}
                  />
                  {d.tasksCompleted > 0 && (
                    <circle
                      cx={x + barWidth / 2}
                      cy={Math.max(16, y - 9)}
                      r={4}
                      fill="#A855F7"
                    />
                  )}
                  <text
                    x={x + barWidth / 2}
                    y={202}
                    textAnchor="middle"
                    className={`text-[10px] font-mono ${
                      isHovered ? 'fill-cyan-300' : 'fill-slate-400'
                    }`}
                  >
                    {rangeDays === 14 && idx % 2 === 1 ? '' : d.shortLabel}
                  </text>
                </g>
              );
            })}

            {moodChartPoints.length > 1 && (
              <polyline
                fill="none"
                stroke="#F59E0B"
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={moodPolylinePoints}
                className="pointer-events-none"
              />
            )}

            {moodChartPoints.map((pt) => (
              <circle
                key={`mood-pt-${pt.idx}`}
                cx={pt.cx}
                cy={pt.cy}
                r={hoveredIdx === pt.idx ? 5.5 : 4}
                fill="#F59E0B"
                stroke="#05070E"
                strokeWidth="1.5"
                className="pointer-events-none"
              />
            ))}
          </svg>
        </div>
      </section>

      {/* Mood vs Productivity Correlation Row */}
      <section className="nexora-glass rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-white">
              Mental State & Output Correlation
            </h3>
            <p className="text-xs text-slate-400">
              Average focus minutes and completed tasks grouped by your logged daily mental state.
            </p>
          </div>
          {moodLogs.length === 0 && (
            <button
              type="button"
              onClick={() => setActivePage('dashboard')}
              className="text-xs font-medium text-cyan-300 hover:underline self-start sm:self-auto"
            >
              Log today’s mood on Overview
            </button>
          )}
        </div>

        {moodSummary.byMood.length === 0 ? (
          <p className="text-sm text-slate-400 py-4">
            No mental state entries logged yet. Use the Daily Mood Pulse widget on Overview to track how mood correlates with your focus output.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3.5">
              {moodSummary.byMood.map((item) => {
                const widthPct = Math.max(
                  6,
                  Math.round((item.avgFocusMinutes / maxMoodAvgFocus) * 100)
                );
                return (
                  <div key={item.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-200 font-medium">
                        {item.label}{' '}
                        <span className="text-slate-500 font-mono tabular-nums">
                          ({item.daysCount}d)
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-cyan-300">
                        {item.avgFocusMinutes}m avg · {item.avgTasksCompleted} tasks/d
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-400 to-cyan-400 transition-all duration-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-medium text-slate-400">Recent Mood Check-ins</p>
              <ul className="divide-y divide-slate-800/70">
                {moodLogs.slice(0, 4).map((entry) => {
                  const opt = MOOD_OPTIONS.find((m) => m.id === entry.mood);
                  return (
                    <li key={entry.id} className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <span className="font-medium text-slate-100">
                          {opt?.label || entry.mood}
                        </span>
                        {entry.note && (
                          <p className="text-slate-400 truncate mt-0.5">{entry.note}</p>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-slate-500 shrink-0">
                        {entry.dateKey} · {entry.score}/5
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* Secondary Breakdown Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="nexora-glass rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-semibold text-white">Task Status Distribution</h3>
          <div className="space-y-3.5">
            {statusBreakdown.map((item) => {
              const pct = tasks.length > 0 ? Math.round((item.count / tasks.length) * 100) : 0;
              return (
                <div key={item.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">{item.label}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="nexora-glass rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-semibold text-white">Goal Progress Snapshot</h3>
          {goals.length === 0 ? (
            <p className="text-sm text-slate-400 py-6">No goals recorded yet.</p>
          ) : (
            <div className="space-y-3.5">
              {goals.slice(0, 5).map((g) => {
                const pct = Math.min(
                  100,
                  Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100)
                );
                return (
                  <div key={g.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-200 truncate pr-2">{g.title}</span>
                      <span className="font-mono tabular-nums text-cyan-300 shrink-0">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
