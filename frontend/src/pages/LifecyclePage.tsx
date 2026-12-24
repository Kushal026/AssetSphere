import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { GitCommitHorizontal, RefreshCw } from 'lucide-react';
import { EmptyState, ErrorBanner, LoadingState } from '../components/FeedbackStates';
import { LearnMore } from '../components/LearnMore';
import { apiRequest } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { LifecycleEvent } from '../types';

const EVENT_TYPES = [
  'registered',
  'assigned',
  'transferred',
  'updated',
  'maintenance_scheduled',
  'maintenance_started',
  'maintenance_completed',
  'retired',
  'archived',
  'restored',
];

export function LifecyclePage() {
  const [events, setEvents] = useState<LifecycleEvent[]>([]);
  const [eventType, setEventType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = eventType ? `?event_type=${encodeURIComponent(eventType)}` : '';
      const res = await apiRequest<{ events: LifecycleEvent[] }>(`/lifecycle${qs}`);
      setEvents(res.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load lifecycle events.');
    } finally {
      setLoading(false);
    }
  }, [eventType]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Asset Lifecycle</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Immutable chronological audit trail from acquisition and ownership transfers to retirement.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
            className="input-field w-52"
          >
            <option value="">All Lifecycle Events</option>
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => void loadEvents()} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadEvents} />}

      <LearnMore
        title="Why do organizations track asset lifecycles?"
        summary="End-to-end lifecycle tracking preserves chain-of-custody, prevents orphan equipment, and informs hardware refresh budgets."
        detail="Assets progress through four core stages: (1) Registration at procurement, (2) Assignment & Department Transfers across employees, (3) Service & Maintenance cycles, and (4) Retirement & Archival. Recording immutable events in PostgreSQL creates a verifiable audit trail for compliance and cost accounting."
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        {[
          { step: '1. Acquisition', desc: 'Registered with serial, cost & warranty' },
          { step: '2. Allocation', desc: 'Assigned to employee & cost center' },
          { step: '3. Servicing', desc: 'Preventive & corrective maintenance' },
          { step: '4. Disposition', desc: 'Retired or archived at end of life' },
        ].map((stage) => (
          <div key={stage.step} className="enterprise-card px-4 py-3">
            <p className="font-semibold text-navy-900">{stage.step}</p>
            <p className="text-slate-500 mt-0.5">{stage.desc}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Loading chronological lifecycle stream..." />
      ) : events.length === 0 ? (
        <EmptyState
          title="No lifecycle events recorded"
          description="Register or transfer an asset in the Asset Registry to start building its lifecycle timeline."
        />
      ) : (
        <div className="enterprise-card divide-y divide-slate-100">
          {events.map((ev) => (
            <div key={ev.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="mt-0.5 rounded-lg bg-navy-50 p-2 text-navy-800 shrink-0">
                  <GitCommitHorizontal className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/assets/${ev.asset_id}`}
                      className="font-mono text-xs font-semibold text-navy-800 hover:underline"
                    >
                      {ev.asset_tag}
                    </Link>
                    <span className="text-sm font-semibold text-slate-900">{ev.asset_name}</span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                      {ev.event_type.replace(/_/g, ' ')}
                    </span>
                  </div>
                  {ev.notes && <p className="text-xs text-slate-600 mt-1">{ev.notes}</p>}
                  {(ev.from_user_name || ev.to_user_name || ev.from_department_name || ev.to_department_name) && (
                    <p className="text-xs text-slate-500 mt-1">
                      Transfer: {ev.from_user_name || 'Unassigned'} ({ev.from_department_name || 'No dept'}) →{' '}
                      <strong className="text-slate-800">
                        {ev.to_user_name || 'Unassigned'} ({ev.to_department_name || 'No dept'})
                      </strong>
                    </p>
                  )}
                  {ev.previous_status && ev.new_status && ev.previous_status !== ev.new_status && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      Status: {ev.previous_status} → <strong>{ev.new_status}</strong>
                    </p>
                  )}
                </div>
              </div>
              <div className="text-right text-xs text-slate-500 shrink-0">
                <p className="font-medium text-slate-700">
                  {ev.performed_by_name || ev.performed_by_email || 'System'}
                </p>
                <p className="mt-0.5">{formatDateTime(ev.created_at)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
