import { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw, Search } from 'lucide-react';
import { EmptyState, ErrorBanner, LoadingState } from '../components/FeedbackStates';
import { StatusBadge } from '../components/StatusBadge';
import { apiRequest } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { ActivityLog } from '../types';

export function ActivityLogsPage() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (status) params.set('status', status);
      if (resourceType) params.set('resource_type', resourceType);
      const res = await apiRequest<{ logs: ActivityLog[] }>(`/logs?${params.toString()}`);
      setLogs(res.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load activity logs.');
    } finally {
      setLoading(false);
    }
  }, [q, status, resourceType]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Activity & Audit Logs</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Centralized monitoring of logins, asset mutations, storage operations, backups, and denied RBAC attempts.
          </p>
        </div>
        <button type="button" onClick={() => void loadLogs()} className="btn-secondary">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadLogs} />}

      <div className="enterprise-card p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter by actor email, action, or resource ID..."
            className="input-field pl-9"
          />
        </div>
        <select value={resourceType} onChange={(e) => setResourceType(e.target.value)} className="input-field">
          <option value="">All Resources</option>
          <option value="asset">Asset</option>
          <option value="maintenance">Maintenance</option>
          <option value="document">Document</option>
          <option value="backup">Backup</option>
          <option value="user">User</option>
          <option value="department">Department</option>
          <option value="session">Session</option>
          <option value="endpoint">Endpoint (RBAC)</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="input-field">
          <option value="">All Outcomes</option>
          <option value="success">Success</option>
          <option value="denied">Denied (403)</option>
          <option value="failure">Failure</option>
        </select>
      </div>

      {loading ? (
        <LoadingState label="Fetching audit trail from PostgreSQL..." />
      ) : logs.length === 0 ? (
        <EmptyState
          title="No matching log entries"
          description="Operational audit logs will appear here as users authenticate and manage cloud assets."
        />
      ) : (
        <div className="enterprise-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 text-left">Timestamp</th>
                  <th className="px-4 py-3 text-left">Action</th>
                  <th className="px-4 py-3 text-left">Actor</th>
                  <th className="px-4 py-3 text-left">Resource</th>
                  <th className="px-4 py-3 text-left">Outcome</th>
                  <th className="px-4 py-3 text-left">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-navy-800 bg-navy-50 px-2 py-0.5 rounded">
                        <Activity className="h-3 w-3" />
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{log.actor_email || 'system'}</div>
                      {log.actor_role && <div className="text-[11px] text-slate-400">{log.actor_role}</div>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                      <span className="capitalize font-medium">{log.resource_type}</span>
                      {log.resource_id && (
                        <div className="font-mono text-[11px] text-slate-400 truncate max-w-[160px]">
                          {log.resource_id}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge value={log.status} />
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 max-w-xs truncate">
                      {Object.keys(log.metadata || {}).length > 0 ? JSON.stringify(log.metadata) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
