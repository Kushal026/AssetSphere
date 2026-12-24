const STYLE_MAP: Record<string, string> = {
  // Asset statuses (Olive #607938, Ochre #CE7F20, Cream #EEDFC7, Espresso #533416)
  active: 'bg-[#607938]/12 text-[#455926] border-[#607938]/35',
  in_maintenance: 'bg-[#EEDFC7]/80 text-[#965810] border-[#CE7F20]/45',
  retired: 'bg-[#F3E9D8] text-[#533416] border-[#D8C6AC]',
  archived: 'bg-stone-100 text-stone-500 border-stone-200',

  // Maintenance statuses
  scheduled: 'bg-[#EEDFC7]/55 text-[#533416] border-[#CE7F20]/35',
  in_progress: 'bg-[#EEDFC7]/85 text-[#965810] border-[#CE7F20]/50',
  completed: 'bg-[#607938]/12 text-[#455926] border-[#607938]/35',
  cancelled: 'bg-stone-100 text-stone-600 border-stone-200',
  overdue: 'bg-rose-50 text-rose-800 border-rose-200',

  // Backup / Cloud / Log statuses
  connected: 'bg-[#607938]/12 text-[#455926] border-[#607938]/35',
  healthy: 'bg-[#607938]/12 text-[#455926] border-[#607938]/35',
  success: 'bg-[#607938]/12 text-[#455926] border-[#607938]/35',
  degraded: 'bg-[#EEDFC7]/85 text-[#965810] border-[#CE7F20]/50',
  unconfigured: 'bg-stone-100 text-stone-600 border-stone-200',
  disconnected: 'bg-rose-50 text-rose-800 border-rose-200',
  failed: 'bg-rose-50 text-rose-800 border-rose-200',
  failure: 'bg-rose-50 text-rose-800 border-rose-200',
  denied: 'bg-rose-50 text-rose-800 border-rose-200',

  // Roles
  administrator: 'bg-[#533416] text-[#FAF6F0] border-[#533416]',
  asset_manager: 'bg-[#EEDFC7] text-[#533416] border-[#CE7F20]/45',
  employee: 'bg-[#FAF6F0] text-[#6E5943] border-[#D8C6AC]',
};

const LABEL_MAP: Record<string, string> = {
  active: 'Active',
  in_maintenance: 'In Maintenance',
  retired: 'Retired',
  archived: 'Archived',
  scheduled: 'Scheduled',
  in_progress: 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  overdue: 'Overdue',
  administrator: 'Administrator',
  asset_manager: 'Asset Manager',
  employee: 'Employee',
  unconfigured: 'Unconfigured',
};

export function StatusBadge({ value, className = '' }: { value: string; className?: string }) {
  const key = value.toLowerCase();
  const style = STYLE_MAP[key] || 'bg-stone-100 text-stone-700 border-stone-200';
  const label = LABEL_MAP[key] || value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium leading-tight ${style} ${className}`}
    >
      {label}
    </span>
  );
}
