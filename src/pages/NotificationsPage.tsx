import React, { useMemo, useState } from 'react';
import { Bell, Check, Plus, Trash2, X } from 'lucide-react';
import { useNexora } from '../context/NexoraContext';
import {
  createNotification,
  deleteNotification,
  toggleNotificationRead,
} from '../lib/nexoraDb';
import {
  FIELD_LIMITS,
  getLocalDateKey,
  NotificationCategory,
} from '../types/nexora';

export function NotificationsPage() {
  const { firebaseUser, notifications, tasks, showToast } = useNexora();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState<NotificationCategory>('reminder');
  const [remindAt, setRemindAt] = useState('');
  const [saving, setSaving] = useState(false);

  const todayKey = getLocalDateKey();

  const dueSoonTasks = useMemo(
    () =>
      tasks.filter(
        (t) => t.status !== 'done' && t.dueDate && t.dueDate <= todayKey
      ),
    [tasks, todayKey]
  );

  const visibleNotifications = useMemo(
    () =>
      notifications.filter((n) => (filter === 'unread' ? !n.isRead : true)),
    [notifications, filter]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !title.trim() || !message.trim()) return;
    setSaving(true);
    try {
      await createNotification(firebaseUser.uid, {
        title: title.trim(),
        message: message.trim(),
        category,
        remindAt: remindAt.trim(),
      });
      setTitle('');
      setMessage('');
      setRemindAt('');
      setModalOpen(false);
      showToast('Reminder scheduled.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold text-white">Notifications & Reminders</h2>
          <p className="text-sm text-slate-400">
            Schedule personal reminders and monitor tasks due today or overdue.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs sm:text-sm font-semibold hover:bg-cyan-400 transition-colors flex items-center gap-2 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Reminder
        </button>
      </div>

      {/* Live Deadline Alerts from actual tasks */}
      {dueSoonTasks.length > 0 && (
        <section className="nexora-glass rounded-2xl p-5 space-y-3 border-amber-400/30">
          <h3 className="text-sm font-semibold text-amber-200">
            Due Today or Overdue ({dueSoonTasks.length})
          </h3>
          <ul className="divide-y divide-slate-800/70">
            {dueSoonTasks.map((t) => (
              <li key={t.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-sm">
                <span className="text-slate-100 truncate">{t.title}</span>
                <span className="text-xs font-mono tabular-nums text-amber-300 shrink-0">
                  Due {t.dueDate}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Segmented Filter */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-slate-800 w-fit">
        {(
          [
            { id: 'all', label: `All (${notifications.length})` },
            { id: 'unread', label: `Unread (${notifications.filter((n) => !n.isRead).length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              filter === tab.id
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Saved Reminders List */}
      <section className="nexora-glass rounded-2xl p-5 sm:p-6">
        {visibleNotifications.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Bell className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-300">No reminders in this view.</p>
            <p className="text-xs text-slate-400">
              Add a scheduled reminder to keep critical priorities visible.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-800/70">
            {visibleNotifications.map((item) => (
              <li
                key={item.id}
                className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h4
                      className={`text-sm font-semibold truncate ${
                        item.isRead ? 'text-slate-400' : 'text-white'
                      }`}
                    >
                      {item.title}
                    </h4>
                    <span className="text-xs text-cyan-300 shrink-0">
                      {item.isRead ? 'Read' : 'Unread'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{item.message}</p>
                  <p className="text-xs text-slate-500">
                    {item.category}
                    {item.remindAt ? ` · Scheduled ${item.remindAt}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() =>
                      firebaseUser &&
                      void toggleNotificationRead(firebaseUser.uid, item.id, !item.isRead)
                    }
                    className="min-h-[38px] px-3 rounded-xl border border-slate-700 text-xs text-slate-200 hover:border-cyan-400/50 flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {item.isRead ? 'Mark Unread' : 'Mark Read'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      firebaseUser && void deleteNotification(firebaseUser.uid, item.id)
                    }
                    aria-label="Delete notification"
                    className="min-w-[38px] min-h-[38px] rounded-xl text-slate-400 hover:text-rose-400 hover:bg-slate-800/70 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md nexora-glass-elevated rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Schedule Reminder</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Title</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.notificationTitleMax}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Weekly Design Review"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Details</label>
                <textarea
                  rows={3}
                  required
                  maxLength={FIELD_LIMITS.notificationMsgMax}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Reminder details..."
                  className="w-full p-3.5 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as NotificationCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white"
                  >
                    <option value="reminder">Reminder</option>
                    <option value="deadline">Deadline</option>
                    <option value="focus">Focus</option>
                    <option value="goal">Goal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Date</label>
                  <input
                    type="date"
                    value={remindAt}
                    onChange={(e) => setRemindAt(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-700 text-slate-300 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-xl bg-cyan-500 text-slate-950 text-sm font-semibold hover:bg-cyan-400"
                >
                  {saving ? 'Saving...' : 'Save Reminder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
