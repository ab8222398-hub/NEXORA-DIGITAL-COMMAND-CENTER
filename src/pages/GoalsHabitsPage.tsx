import React, { useMemo, useState } from 'react';
import { Check, Flame, Minus, Plus, Target, Trash2, X } from 'lucide-react';
import { useNexora } from '../context/NexoraContext';
import {
  createGoal,
  createHabit,
  deleteGoal,
  deleteHabit,
  toggleHabitDate,
  updateGoalProgress,
} from '../lib/nexoraDb';
import {
  FIELD_LIMITS,
  getLocalDateKey,
  GoalCategory,
  HabitCadence,
} from '../types/nexora';

export function GoalsHabitsPage() {
  const { firebaseUser, goals, habits, dataLoading, showToast } = useNexora();

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCategory, setGoalCategory] = useState<GoalCategory>('career');
  const [goalTarget, setGoalTarget] = useState(10);
  const [goalUnit, setGoalUnit] = useState('sessions');
  const [goalDeadline, setGoalDeadline] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);

  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [habitTitle, setHabitTitle] = useState('');
  const [habitCadence, setHabitCadence] = useState<HabitCadence>('daily');
  const [habitTargetPerWeek, setHabitTargetPerWeek] = useState(7);
  const [savingHabit, setSavingHabit] = useState(false);

  const last7Days = useMemo(() => {
    const days: { key: string; label: string; dayNum: number }[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      days.push({
        key: getLocalDateKey(d),
        label: d.toLocaleDateString([], { weekday: 'short' }).slice(0, 1),
        dayNum: d.getDate(),
      });
    }
    return days;
  }, []);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !goalTitle.trim()) return;
    setSavingGoal(true);
    try {
      await createGoal(firebaseUser.uid, {
        title: goalTitle.trim(),
        category: goalCategory,
        targetValue: goalTarget,
        currentValue: 0,
        unit: goalUnit.trim() || 'units',
        deadline: goalDeadline.trim(),
      });
      setGoalTitle('');
      setGoalModalOpen(false);
      showToast('Goal added.');
    } finally {
      setSavingGoal(false);
    }
  };

  const handleCreateHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !habitTitle.trim()) return;
    setSavingHabit(true);
    try {
      await createHabit(firebaseUser.uid, {
        title: habitTitle.trim(),
        cadence: habitCadence,
        targetPerWeek: habitTargetPerWeek,
      });
      setHabitTitle('');
      setHabitModalOpen(false);
      showToast('Habit added.');
    } finally {
      setSavingHabit(false);
    }
  };

  if (dataLoading) {
    return (
      <div className="space-y-6">
        <div className="h-48 rounded-2xl nexora-glass animate-pulse" />
        <div className="h-64 rounded-2xl nexora-glass animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Goals Section */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-semibold text-white">Goals & Milestones</h2>
            <p className="text-sm text-slate-400">
              Track quantitative milestones across career, health, and learning.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGoalModalOpen(true)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs sm:text-sm font-semibold hover:bg-cyan-400 transition-colors flex items-center gap-2 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Goal
          </button>
        </div>

        {goals.length === 0 ? (
          <div className="nexora-glass rounded-2xl p-8 text-center space-y-2">
            <Target className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-300">No goals created yet.</p>
            <p className="text-xs text-slate-400">
              Set a measurable target to monitor progress over time.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {goals.map((goal) => {
              const pct = Math.min(
                100,
                Math.round((goal.currentValue / Math.max(1, goal.targetValue)) * 100)
              );
              const achieved = goal.status === 'achieved';
              return (
                <div key={goal.id} className="nexora-glass rounded-2xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-white truncate">{goal.title}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {goal.category} · {achieved ? 'Achieved' : 'Active'}
                        {goal.deadline ? ` · Target ${goal.deadline}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        firebaseUser && void deleteGoal(firebaseUser.uid, goal.id, goal.title)
                      }
                      aria-label={`Delete ${goal.title}`}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-400 hover:bg-slate-800/70"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-slate-300">
                        {goal.currentValue} / {goal.targetValue} {goal.unit}
                      </span>
                      <span className={achieved ? 'text-emerald-400' : 'text-cyan-300'}>
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          achieved
                            ? 'bg-emerald-400'
                            : 'bg-gradient-to-r from-cyan-400 to-blue-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        firebaseUser &&
                        void updateGoalProgress(
                          firebaseUser.uid,
                          goal.id,
                          goal.title,
                          Math.max(0, goal.currentValue - 1),
                          goal.targetValue
                        )
                      }
                      aria-label="Decrease progress"
                      className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-700 bg-slate-900/70 text-slate-300 hover:text-white flex items-center justify-center"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        firebaseUser &&
                        void updateGoalProgress(
                          firebaseUser.uid,
                          goal.id,
                          goal.title,
                          goal.currentValue + 1,
                          goal.targetValue
                        )
                      }
                      aria-label="Increase progress"
                      className="min-h-[40px] px-4 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/25 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      Log Progress
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Habits Section */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-semibold text-white">Habit Matrix</h2>
            <p className="text-sm text-slate-400">
              Tap any day over the past week to log consistency and maintain streaks.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHabitModalOpen(true)}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-purple-400/40 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25 text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Habit
          </button>
        </div>

        {habits.length === 0 ? (
          <div className="nexora-glass rounded-2xl p-8 text-center space-y-2">
            <Flame className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-300">No habits tracked yet.</p>
          </div>
        ) : (
          <div className="nexora-glass rounded-2xl p-4 sm:p-6 divide-y divide-slate-800/70">
            {habits.map((habit) => (
              <div
                key={habit.id}
                className="py-4 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-medium text-white">{habit.title}</h3>
                    <p className="text-xs text-slate-400 font-mono tabular-nums">
                      {habit.cadence} · Target {habit.targetPerWeek}/wk · {habit.streak}d streak
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      firebaseUser && void deleteHabit(firebaseUser.uid, habit.id, habit.title)
                    }
                    aria-label={`Delete ${habit.title}`}
                    className="lg:hidden min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto">
                  {last7Days.map((day) => {
                    const checked = habit.completedDates.includes(day.key);
                    return (
                      <button
                        key={day.key}
                        type="button"
                        onClick={() =>
                          firebaseUser &&
                          void toggleHabitDate(
                            firebaseUser.uid,
                            habit.id,
                            habit.title,
                            habit.completedDates,
                            day.key
                          )
                        }
                        className={`min-w-[44px] min-h-[52px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors ${
                          checked
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                            : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <span className="text-[10px] font-medium">{day.label}</span>
                        <span className="text-xs font-mono tabular-nums flex items-center gap-0.5">
                          {checked ? <Check className="w-3.5 h-3.5 text-cyan-300" /> : day.dayNum}
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() =>
                      firebaseUser && void deleteHabit(firebaseUser.uid, habit.id, habit.title)
                    }
                    aria-label={`Delete ${habit.title}`}
                    className="hidden lg:flex min-w-[40px] min-h-[40px] items-center justify-center rounded-xl text-slate-400 hover:text-rose-400 hover:bg-slate-800/70 ml-1"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Goal Modal */}
      {goalModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md nexora-glass-elevated rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Create Goal</h3>
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateGoal} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Goal Title</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.goalTitleMax}
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="e.g. Ship 10 Architecture Specs"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                  <select
                    value={goalCategory}
                    onChange={(e) => setGoalCategory(e.target.value as GoalCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white"
                  >
                    <option value="career">Career</option>
                    <option value="health">Health</option>
                    <option value="learning">Learning</option>
                    <option value="creative">Creative</option>
                    <option value="finance">Finance</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Target</label>
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm font-mono tabular-nums text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Unit</label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.goalUnitMax}
                    value={goalUnit}
                    onChange={(e) => setGoalUnit(e.target.value)}
                    placeholder="hours, books, km"
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Deadline</label>
                  <input
                    type="date"
                    value={goalDeadline}
                    onChange={(e) => setGoalDeadline(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-700 text-slate-300 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingGoal}
                  className="min-h-[44px] px-5 rounded-xl bg-cyan-500 text-slate-950 text-sm font-semibold hover:bg-cyan-400"
                >
                  {savingGoal ? 'Saving...' : 'Create Goal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Habit Modal */}
      {habitModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md nexora-glass-elevated rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Create Habit</h3>
              <button
                type="button"
                onClick={() => setHabitModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateHabit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Habit Title</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.habitTitleMax}
                  value={habitTitle}
                  onChange={(e) => setHabitTitle(e.target.value)}
                  placeholder="e.g. 20m Daily Reading"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Cadence</label>
                  <select
                    value={habitCadence}
                    onChange={(e) => setHabitCadence(e.target.value as HabitCadence)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekdays">Weekdays</option>
                    <option value="weekends">Weekends</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Weekly Target</label>
                  <input
                    type="number"
                    min={1}
                    max={7}
                    value={habitTargetPerWeek}
                    onChange={(e) => setHabitTargetPerWeek(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm font-mono tabular-nums text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setHabitModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-700 text-slate-300 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingHabit}
                  className="min-h-[44px] px-5 rounded-xl bg-purple-500 text-white text-sm font-semibold hover:bg-purple-400"
                >
                  {savingHabit ? 'Saving...' : 'Create Habit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
