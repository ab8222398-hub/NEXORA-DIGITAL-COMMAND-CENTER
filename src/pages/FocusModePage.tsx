import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Pause, Play, RotateCcw } from 'lucide-react';
import { useNexora } from '../context/NexoraContext';
import { logFocusSession } from '../lib/nexoraDb';
import { FIELD_LIMITS, FocusModeType, getLocalDateKey } from '../types/nexora';

const PRESET_DURATIONS: Record<FocusModeType, number[]> = {
  deep_work: [25, 50, 90],
  sprint: [15, 25, 45],
  recovery: [5, 10, 15],
};

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.75);
  } catch {
    // Audio playback optional
  }
}

export function FocusModePage() {
  const { firebaseUser, profile, tasks, focusSessions, showToast } = useNexora();

  const [mode, setMode] = useState<FocusModeType>('deep_work');
  const [durationMinutes, setDurationMinutes] = useState<number>(25);
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessionLabel, setSessionLabel] = useState('Deep Execution Block');
  const [linkedTaskId, setLinkedTaskId] = useState('');
  const [saving, setSaving] = useState(false);

  const completedRef = useRef(false);

  const totalSeconds = durationMinutes * 60;
  const elapsedSeconds = Math.max(0, totalSeconds - secondsLeft);
  const progressPct = totalSeconds > 0 ? Math.min(100, (elapsedSeconds / totalSeconds) * 100) : 0;

  const handleSelectMode = (nextMode: FocusModeType) => {
    setRunning(false);
    completedRef.current = false;
    setMode(nextMode);
    const defaultMin = PRESET_DURATIONS[nextMode][0];
    setDurationMinutes(defaultMin);
    setSecondsLeft(defaultMin * 60);
  };

  const handleSelectMinutes = (mins: number) => {
    setRunning(false);
    completedRef.current = false;
    setDurationMinutes(mins);
    setSecondsLeft(mins * 60);
  };

  const persistCompletedSession = async (loggedMinutes: number) => {
    if (!firebaseUser) return;
    setSaving(true);
    try {
      const linkedTask = tasks.find((t) => t.id === linkedTaskId);
      const label = linkedTask ? linkedTask.title : sessionLabel.trim() || 'Focus Block';
      await logFocusSession(firebaseUser.uid, {
        label,
        taskId: linkedTaskId,
        durationMinutes: Math.max(1, loggedMinutes),
        mode,
      });
      if (profile?.soundEnabled) playChime();
      showToast(`Logged ${loggedMinutes}m focus session.`);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          if (!completedRef.current) {
            completedRef.current = true;
            void persistCompletedSession(durationMinutes);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  });

  const handleReset = () => {
    setRunning(false);
    completedRef.current = false;
    setSecondsLeft(durationMinutes * 60);
  };

  const handleLogNow = async () => {
    const minsElapsed = Math.max(1, Math.round(elapsedSeconds / 60) || durationMinutes);
    setRunning(false);
    completedRef.current = true;
    await persistCompletedSession(minsElapsed);
    setSecondsLeft(durationMinutes * 60);
    completedRef.current = false;
  };

  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');

  const todayKey = getLocalDateKey();
  const todayMinutes = useMemo(
    () =>
      focusSessions
        .filter((s) => s.dateKey === todayKey)
        .reduce((sum, s) => sum + s.durationMinutes, 0),
    [focusSessions, todayKey]
  );

  const openTasks = useMemo(() => tasks.filter((t) => t.status !== 'done'), [tasks]);

  const circumference = 2 * Math.PI * 108;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Timer Console */}
      <section className="lg:col-span-7 nexora-glass-elevated rounded-3xl p-6 sm:p-8 flex flex-col items-center space-y-6">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-slate-800">
          {(
            [
              { id: 'deep_work', label: 'Deep Work' },
              { id: 'sprint', label: 'Sprint' },
              { id: 'recovery', label: 'Recovery' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handleSelectMode(m.id)}
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                mode === m.id
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Circular Timer Ring */}
        <div className="relative w-60 h-60 sm:w-64 sm:h-64 flex items-center justify-center">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 240 240">
            <circle
              cx="120"
              cy="120"
              r="108"
              fill="none"
              stroke="rgba(148,163,184,0.12)"
              strokeWidth="8"
            />
            <circle
              cx="120"
              cy="120"
              r="108"
              fill="none"
              stroke={mode === 'recovery' ? '#A855F7' : '#22D3EE'}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - progressPct / 100)}
              className="transition-all duration-300"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-5xl font-bold font-mono tabular-nums text-white tracking-tight">
              {minsDisplay}:{secsDisplay}
            </span>
            <span className="text-xs text-slate-400 mt-1.5">
              {running ? 'Session active' : 'Ready'}
            </span>
          </div>
        </div>

        {/* Duration Presets */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {PRESET_DURATIONS[mode].map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => handleSelectMinutes(mins)}
              className={`min-h-[38px] px-4 rounded-xl border text-xs font-mono tabular-nums transition-colors ${
                durationMinutes === mins
                  ? 'bg-slate-800 border-cyan-400 text-cyan-200'
                  : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {mins}m
            </button>
          ))}
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3 w-full">
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className="min-h-[48px] px-7 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-semibold text-sm hover:brightness-110 transition-all flex items-center gap-2"
          >
            {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {running ? 'Pause' : 'Start Focus'}
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="min-h-[48px] px-4 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-200 hover:text-white text-sm flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            Reset
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleLogNow()}
            className="min-h-[48px] px-4 rounded-xl border border-purple-400/40 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25 text-sm font-medium flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" />
            {saving ? 'Logging...' : 'Complete & Log'}
          </button>
        </div>
      </section>

      {/* Session Context & Recent History */}
      <div className="lg:col-span-5 space-y-5">
        <section className="nexora-glass rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-white">Session Target</h3>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Link Open Task (Optional)
            </label>
            <select
              value={linkedTaskId}
              onChange={(e) => setLinkedTaskId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
            >
              <option value="">Standalone Focus Session</option>
              {openTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>

          {!linkedTaskId && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Session Label
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.focusLabelMax}
                value={sessionLabel}
                onChange={(e) => setSessionLabel(e.target.value)}
                placeholder="What are you focusing on?"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
          )}

          <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
            <span className="text-slate-400">Logged Today</span>
            <span className="font-mono tabular-nums text-cyan-300 font-semibold">
              {todayMinutes} / {profile?.dailyFocusTargetMinutes || 120}m
            </span>
          </div>
        </section>

        <section className="nexora-glass rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">Recent Focus Sessions</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {focusSessions.length} total
            </span>
          </div>

          {focusSessions.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">
              Complete a focus block to record your first session.
            </p>
          ) : (
            <ul className="divide-y divide-slate-800/70">
              {focusSessions.slice(0, 6).map((s) => (
                <li key={s.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-slate-100 truncate">{s.label}</p>
                    <p className="text-xs text-slate-400">
                      {s.mode.replace('_', ' ')} · {s.dateKey}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-cyan-300 shrink-0">
                    {s.durationMinutes}m
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
