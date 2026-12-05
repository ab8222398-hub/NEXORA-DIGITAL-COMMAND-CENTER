import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, LayoutGrid, Plus, RotateCcw } from 'lucide-react';
import { useNexora } from '../context/NexoraContext';
import { updateUserWidgets } from '../lib/nexoraDb';
import {
  DEFAULT_ENABLED_WIDGETS,
  WIDGET_CATALOG,
  WidgetCatalogItem,
  WidgetId,
} from '../types/nexora';

export function WidgetMarketplacePage() {
  const { firebaseUser, profile, showToast } = useNexora();
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [saving, setSaving] = useState(false);

  const enabledWidgets = useMemo<WidgetId[]>(() => {
    const base = profile?.enabledWidgets?.length
      ? [...profile.enabledWidgets]
      : [...DEFAULT_ENABLED_WIDGETS];
    const hasSeenMood = profile?.widgetOrder?.includes('mood_pulse') ?? true;
    if (profile && !hasSeenMood && !base.includes('mood_pulse')) {
      base.push('mood_pulse');
    }
    return base;
  }, [profile]);

  const widgetOrder: WidgetId[] = useMemo(() => {
    const base = profile?.widgetOrder?.length
      ? [...profile.widgetOrder]
      : [...DEFAULT_ENABLED_WIDGETS];
    for (const item of WIDGET_CATALOG) {
      if (!base.includes(item.id)) base.push(item.id);
    }
    return base;
  }, [profile]);

  const handleToggleWidget = async (id: WidgetId) => {
    if (!firebaseUser || saving) return;
    setSaving(true);
    try {
      const exists = enabledWidgets.includes(id);
      const nextEnabled = exists
        ? enabledWidgets.filter((w) => w !== id)
        : [...enabledWidgets, id];
      await updateUserWidgets(firebaseUser.uid, nextEnabled, widgetOrder);
      showToast(exists ? 'Widget removed from overview.' : 'Widget added to overview.');
    } finally {
      setSaving(false);
    }
  };

  const handleMove = async (id: WidgetId, direction: -1 | 1) => {
    if (!firebaseUser || saving) return;
    const idx = widgetOrder.indexOf(id);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= widgetOrder.length) return;
    const nextOrder = [...widgetOrder];
    const [removed] = nextOrder.splice(idx, 1);
    nextOrder.splice(targetIdx, 0, removed);

    setSaving(true);
    try {
      await updateUserWidgets(firebaseUser.uid, enabledWidgets, nextOrder);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!firebaseUser || saving) return;
    setSaving(true);
    try {
      await updateUserWidgets(
        firebaseUser.uid,
        DEFAULT_ENABLED_WIDGETS,
        WIDGET_CATALOG.map((w) => w.id)
      );
      showToast('Default dashboard layout restored.');
    } finally {
      setSaving(false);
    }
  };

  const orderedCatalog: WidgetCatalogItem[] = useMemo(() => {
    const map = new Map(WIDGET_CATALOG.map((w) => [w.id, w]));
    return widgetOrder
      .map((id) => map.get(id))
      .filter((item): item is WidgetCatalogItem => Boolean(item))
      .filter((item) => categoryFilter === 'All' || item.category === categoryFilter);
  }, [widgetOrder, categoryFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold text-white">Widget Marketplace</h2>
          <p className="text-sm text-slate-400">
            Enable, disable, and reorder modular widgets on your Overview dashboard.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleReset()}
          className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:text-white text-xs sm:text-sm flex items-center gap-2 self-start sm:self-auto"
        >
          <RotateCcw className="w-4 h-4" />
          Reset Default Layout
        </button>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-slate-800 w-fit">
        {['All', 'Productivity', 'Analytics', 'Intelligence', 'System'].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              categoryFilter === cat
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Widget Catalog Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {orderedCatalog.map((widget) => {
          const isEnabled = enabledWidgets.includes(widget.id);
          const pos = widgetOrder.indexOf(widget.id);

          return (
            <div
              key={widget.id}
              className={`nexora-glass rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                isEnabled ? 'border-cyan-400/35' : 'opacity-85'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <LayoutGrid className="w-4 h-4 text-cyan-300 shrink-0" />
                    <h3 className="text-base font-semibold text-white">{widget.name}</h3>
                  </div>
                  <p className="text-xs text-slate-400">
                    {widget.category} · {isEnabled ? 'Active on dashboard' : 'Hidden'}
                  </p>
                  <p className="text-sm text-slate-300 leading-relaxed pt-1">
                    {widget.description}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800/70">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saving || pos <= 0}
                    onClick={() => void handleMove(widget.id, -1)}
                    aria-label={`Move ${widget.name} up`}
                    className="min-w-[38px] min-h-[38px] rounded-xl border border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white disabled:opacity-35 flex items-center justify-center"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={saving || pos >= widgetOrder.length - 1}
                    onClick={() => void handleMove(widget.id, 1)}
                    aria-label={`Move ${widget.name} down`}
                    className="min-w-[38px] min-h-[38px] rounded-xl border border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white disabled:opacity-35 flex items-center justify-center"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleToggleWidget(widget.id)}
                  className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    isEnabled
                      ? 'bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 hover:bg-rose-500/15 hover:border-rose-400/40 hover:text-rose-200'
                      : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                  }`}
                >
                  {isEnabled ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Enabled
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      Add Widget
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
