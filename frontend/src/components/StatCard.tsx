import { LucideIcon } from 'lucide-react';

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = 'navy',
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: LucideIcon;
  accent?: 'navy' | 'emerald' | 'amber' | 'rose' | 'slate';
}) {
  const valueColors: Record<string, string> = {
    navy: 'text-zinc-950',
    emerald: 'text-emerald-800',
    amber: 'text-amber-800',
    rose: 'text-rose-800',
    slate: 'text-zinc-700',
  };

  return (
    <div className="enterprise-card p-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{title}</p>
        <p className={`mt-1.5 text-xl font-semibold tracking-tight tabular-nums truncate ${valueColors[accent]}`}>
          {value}
        </p>
        {subtitle && <p className="mt-0.5 text-[11px] text-zinc-500 truncate">{subtitle}</p>}
      </div>
      {Icon && <Icon className="h-4 w-4 text-zinc-400 shrink-0 mt-0.5" />}
    </div>
  );
}
