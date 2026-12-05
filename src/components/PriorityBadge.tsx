import React from 'react';
import { AlertOctagon, ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { PriorityLevel } from '../types/nexora';

export const PRIORITY_ORDER: Record<PriorityLevel, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export const PRIORITY_CONFIG: Record<
  PriorityLevel,
  {
    label: string;
    badgeClass: string;
    selectedClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  critical: {
    label: 'Critical',
    badgeClass: 'bg-rose-500/20 border-rose-400/50 text-rose-200',
    selectedClass: 'bg-rose-500/25 border-rose-400 text-rose-100',
    icon: AlertOctagon,
  },
  high: {
    label: 'High',
    badgeClass: 'bg-amber-500/15 border-amber-400/45 text-amber-200',
    selectedClass: 'bg-amber-500/20 border-amber-400 text-amber-100',
    icon: ArrowUp,
  },
  medium: {
    label: 'Medium',
    badgeClass: 'bg-blue-500/15 border-blue-400/40 text-blue-200',
    selectedClass: 'bg-blue-500/20 border-blue-400 text-blue-100',
    icon: Minus,
  },
  low: {
    label: 'Low',
    badgeClass: 'bg-slate-800/80 border-slate-600/50 text-slate-300',
    selectedClass: 'bg-slate-700/80 border-slate-400 text-slate-100',
    icon: ArrowDown,
  },
};

export function PriorityBadge({
  priority,
  compact = false,
}: {
  priority: PriorityLevel;
  compact?: boolean;
}) {
  const cfg = PRIORITY_CONFIG[priority] || PRIORITY_CONFIG.medium;
  const Icon = cfg.icon;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border font-medium whitespace-nowrap shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs'
      } ${cfg.badgeClass}`}
    >
      <Icon className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
      <span>{cfg.label}</span>
    </span>
  );
}

export function PrioritySelector({
  value,
  onChange,
}: {
  value: PriorityLevel;
  onChange: (next: PriorityLevel) => void;
}) {
  const levels: PriorityLevel[] = ['low', 'medium', 'high', 'critical'];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Priority level">
      {levels.map((lvl) => {
        const cfg = PRIORITY_CONFIG[lvl];
        const Icon = cfg.icon;
        const active = value === lvl;
        return (
          <button
            key={lvl}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(lvl)}
            className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              active
                ? cfg.selectedClass
                : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{cfg.label}</span>
          </button>
        );
      })}
    </div>
  );
}
