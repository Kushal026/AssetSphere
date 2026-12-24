import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Cloud,
  Database,
  ExternalLink,
  GitBranch,
  HardDrive,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { ErrorBanner, LoadingState } from '../components/FeedbackStates';
import { StatusBadge } from '../components/StatusBadge';
import { CloudArchitectureSection } from '../components/cloud/CloudArchitectureSection';
import { CloudBackupLab } from '../components/cloud/CloudBackupLab';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL, apiRequest } from '../lib/api';
import { formatBytes, formatDateTime } from '../lib/format';
import { BackupRecord, CloudStatusData } from '../types';

type CloudTab = 'overview' | 'storage' | 'backups' | 'deployment';

export function CloudInfrastructurePage() {
  const { permissions } = useAuth();
  const [activeTab, setActiveTab] = useState<CloudTab>('overview');
  const [status, setStatus] = useState<CloudStatusData | null>(null);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTelemetry = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError(null);
      try {
        const cloudRes = await apiRequest<CloudStatusData>('/cloud/status');
        setStatus(cloudRes);

        if (permissions?.canViewLogs) {
          const bRes = await apiRequest<{ backups: BackupRecord[] }>('/backups');
          setBackups(bRes.backups);
        } else {
          setBackups(cloudRes.backups.recentBackups);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to probe cloud services.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [permissions?.canViewLogs]
  );

  useEffect(() => {
    void loadTelemetry(false);
  }, [loadTelemetry]);

  if (loading) return <LoadingState label="Checking live cloud service connectivity..." />;
  if (error && !status) return <ErrorBanner message={error} onRetry={() => void loadTelemetry(false)} />;
  if (!status) return null;

  const browserOrigin = typeof window !== 'undefined' ? window.location.origin : 'Unknown';

  const tabs: Array<{ id: CloudTab; label: string; icon: typeof Cloud }> = [
    { id: 'overview', label: 'Service Health & Topology', icon: Cloud },
    { id: 'storage', label: 'Database & Object Storage', icon: Database },
    { id: 'backups', label: 'Backups & Recovery', icon: ShieldCheck },
    { id: 'deployment', label: 'Deployment & Runtime', icon: GitBranch },
  ];

  const tableRows = status.tableCounts
    ? [
        { table: 'assets', label: 'Registered Assets', count: status.tableCounts.assets, to: '/assets' },
        { table: 'users', label: 'User Accounts & Roles', count: status.tableCounts.users, to: '/departments' },
        { table: 'departments', label: 'Departments', count: status.tableCounts.departments, to: '/departments' },
        { table: 'maintenance_records', label: 'Maintenance Tickets', count: status.tableCounts.maintenance_records, to: '/maintenance' },
        { table: 'asset_lifecycle_events', label: 'Lifecycle Events', count: status.tableCounts.asset_lifecycle_events, to: '/lifecycle' },
        { table: 'asset_documents', label: 'Document Metadata', count: status.tableCounts.asset_documents, to: '/documents' },
        { table: 'activity_logs', label: 'Activity Logs', count: status.tableCounts.activity_logs, to: '/logs' },
        { table: 'backup_records', label: 'Backup Records', count: status.tableCounts.backup_records, to: '' },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E5D7C3] pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#533416]">
            Cloud Infrastructure & Operations
          </h1>
          <p className="text-xs text-[#7A5E40] mt-0.5">
            Live service connectivity, cloud database and object storage status, backup administration, and runtime configuration.
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void loadTelemetry(true)}
          className="btn-secondary shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Checking...' : 'Refresh Status'}
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadTelemetry(true)} />}

      {status.missingCredentials.length > 0 && (
        <div className="rounded-md border border-[#CE7F20]/40 bg-[#EEDFC7]/70 p-3.5 text-xs text-[#533416] flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-[#CE7F20] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Missing Backend Cloud Environment Variables</p>
            <p className="mt-0.5">
              Unset variables:{' '}
              <span className="font-mono font-semibold">{status.missingCredentials.join(', ')}</span>.
            </p>
          </div>
        </div>
      )}

      {/* Live Connectivity Strip */}
      <section aria-label="Live service connectivity" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#7A5E40]">
            Service Connectivity (Checked {formatDateTime(status.timestamp)})
          </h2>
        </div>

        <div className="enterprise-card overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-[#E5D7C3]">
            <div className="p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#533416]">
                  <Cloud className="h-3.5 w-3.5 text-[#7A5E40]" /> Frontend
                </span>
                <StatusBadge value="connected" />
              </div>
              <p className="text-[11px] text-[#7A5E40]">Vercel Edge SPA</p>
              <p className="font-mono text-[11px] text-[#2A1B0C] truncate" title={browserOrigin}>
                {browserOrigin}
              </p>
            </div>

            <div className="p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#533416]">
                  <Server className="h-3.5 w-3.5 text-[#7A5E40]" /> Backend API
                </span>
                <StatusBadge value={status.backend.status} />
              </div>
              <p className="text-[11px] text-[#7A5E40]">
                {status.backend.provider} • Node {status.backend.nodeVersion}
              </p>
              <p className="text-[11px] text-[#2A1B0C]">
                Stateless REST ({status.backend.environment})
              </p>
            </div>

            <div className="p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#533416]">
                  <Database className="h-3.5 w-3.5 text-[#7A5E40]" /> PostgreSQL
                </span>
                <StatusBadge value={status.database.status} />
              </div>
              <p className="text-[11px] text-[#7A5E40]">
                {status.database.serverVersion ? `PG ${status.database.serverVersion}` : 'Supabase DB'}
              </p>
              {status.database.error ? (
                <p className="text-[11px] text-rose-700 truncate" title={status.database.error}>
                  {status.database.error}
                </p>
              ) : (
                <p className="font-mono text-[11px] text-[#2A1B0C]">
                  Latency: <strong>{status.database.latencyMs ?? '—'} ms</strong>
                </p>
              )}
            </div>

            <div className="p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#533416]">
                  <Lock className="h-3.5 w-3.5 text-[#7A5E40]" /> Auth Service
                </span>
                <StatusBadge value={status.authentication.status} />
              </div>
              <p className="text-[11px] text-[#7A5E40]">{status.authentication.provider}</p>
              {status.authentication.error ? (
                <p className="text-[11px] text-rose-700 truncate" title={status.authentication.error}>
                  {status.authentication.error}
                </p>
              ) : (
                <p className="font-mono text-[11px] text-[#2A1B0C]">
                  Latency: <strong>{status.authentication.latencyMs ?? '—'} ms</strong>
                </p>
              )}
            </div>

            <div className="p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#533416]">
                  <HardDrive className="h-3.5 w-3.5 text-[#7A5E40]" /> Object Storage
                </span>
                <StatusBadge value={status.storage.status} />
              </div>
              <p className="text-[11px] text-[#7A5E40]">{status.storage.provider}</p>
              {status.storage.error ? (
                <p className="text-[11px] text-rose-700 truncate" title={status.storage.error}>
                  {status.storage.error}
                </p>
              ) : (
                <p className="font-mono text-[11px] text-[#2A1B0C]">
                  Latency: <strong>{status.storage.latencyMs ?? '—'} ms</strong> ({status.storage.availableBuckets.length} buckets)
                </p>
              )}
            </div>
          </div>
          <div className="border-t border-[#E5D7C3] bg-[#FAF6F0] px-4 py-2 text-[11px] text-[#7A5E40]">
            {status.telemetryNote}
          </div>
        </div>
      </section>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap border-b border-[#E5D7C3] gap-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs border-b-2 transition-colors ${
                active
                  ? 'border-[#CE7F20] text-[#533416] font-semibold'
                  : 'border-transparent text-[#7A5E40] font-medium hover:text-[#533416]'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#CE7F20]' : ''}`} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Service Health & Topology */}
      {activeTab === 'overview' && <CloudArchitectureSection status={status} />}

      {/* Tab 2: Database & Object Storage */}
      {activeTab === 'storage' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* PostgreSQL Table Overview */}
          <div className="enterprise-card overflow-hidden">
            <div className="border-b border-[#E5D7C3] px-4 py-3 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#533416]">PostgreSQL Schema Overview</h2>
                <p className="text-xs text-[#7A5E40]">Live row counts across relational tables</p>
              </div>
              <span className="font-mono text-[11px] text-[#7A5E40]">
                {status.database.serverVersion ? `PG ${status.database.serverVersion}` : ''}
              </span>
            </div>
            {tableRows.length === 0 ? (
              <div className="p-6 text-xs text-[#7A5E40]">
                Database is not connected. Configure <code className="font-mono">DATABASE_URL</code> on the backend.
              </div>
            ) : (
              <table className="min-w-full divide-y divide-[#E5D7C3] text-xs">
                <thead className="bg-[#FAF6F0] text-[#7A5E40] font-semibold uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Table</th>
                    <th className="px-4 py-2.5 text-left">Domain</th>
                    <th className="px-4 py-2.5 text-right">Rows</th>
                    <th className="px-4 py-2.5 text-right">Module</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1E7D8] bg-white">
                  {tableRows.map((row) => (
                    <tr key={row.table}>
                      <td className="px-4 py-2.5 font-mono font-medium text-[#533416]">{row.table}</td>
                      <td className="px-4 py-2.5 text-[#6E5943]">{row.label}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#2A1B0C] tabular-nums">
                        {row.count}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {row.to ? (
                          <Link to={row.to} className="text-[#533416] font-medium hover:text-[#CE7F20]">
                            Open
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setActiveTab('backups')}
                            className="text-[#533416] font-medium hover:text-[#CE7F20]"
                          >
                            Backups
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Supabase Storage Buckets */}
          <div className="enterprise-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5D7C3] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#533416]">Supabase Storage Buckets</h2>
                <p className="text-xs text-[#7A5E40]">Private object storage for documents and backup archives</p>
              </div>
              <StatusBadge value={status.storage.status} />
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-md border border-[#E5D7C3] bg-[#FAF6F0] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono font-semibold text-[#533416]">{status.storage.documentsBucket}</p>
                  <p className="text-[#7A5E40] mt-0.5">
                    Asset invoices, warranties, maintenance reports, and photos (signed URL access)
                  </p>
                  <p className="font-mono text-[11px] text-[#2A1B0C] mt-1.5">
                    {status.storage.trackedDocumentsCount} tracked objects •{' '}
                    {formatBytes(status.storage.trackedDocumentsBytes)}
                  </p>
                </div>
                <Link to="/documents" className="btn-secondary shrink-0">
                  Manage Files <ArrowRight className="h-3 w-3" />
                </Link>
              </div>

              <div className="rounded-md border border-[#E5D7C3] bg-[#FAF6F0] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono font-semibold text-[#533416]">{status.storage.backupsBucket}</p>
                  <p className="text-[#7A5E40] mt-0.5">
                    Compressed `.json.gz` PostgreSQL snapshots with SHA-256 verification
                  </p>
                  <p className="font-mono text-[11px] text-[#2A1B0C] mt-1.5">
                    {status.storage.trackedBackupsCount} completed archives •{' '}
                    {formatBytes(status.storage.trackedBackupsBytes)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('backups')}
                  className="btn-secondary shrink-0"
                >
                  Backups <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>

            <p className="text-[11px] text-[#7A5E40]">
              Object counts and sizes above reflect records tracked in PostgreSQL (`asset_documents` and `backup_records`); provider bucket quota is managed in Supabase Dashboard.
            </p>
          </div>
        </div>
      )}

      {/* Tab 3: Backups & Recovery */}
      {activeTab === 'backups' && (
        <CloudBackupLab status={status} backups={backups} onBackupChanged={() => loadTelemetry(true)} />
      )}

      {/* Tab 4: Deployment & Runtime */}
      {activeTab === 'deployment' && (
        <div className="enterprise-card p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5D7C3] pb-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[#533416]">Deployment & Runtime Configuration</h2>
              <p className="text-xs text-[#7A5E40] mt-0.5">
                Active endpoints, CORS origins, and external cloud provider consoles.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href="https://vercel.com/dashboard"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary py-1 px-2.5 text-[11px]"
              >
                Vercel <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="https://dashboard.render.com"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary py-1 px-2.5 text-[11px]"
              >
                Render <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="https://supabase.com/dashboard"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary py-1 px-2.5 text-[11px]"
              >
                Supabase <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <dl className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-md border border-[#E5D7C3] bg-[#FAF6F0] p-3.5 space-y-1">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#7A5E40]">
                API Base Endpoint
              </dt>
              <dd className="font-mono text-[#533416] break-all">{API_BASE_URL}</dd>
            </div>
            <div className="rounded-md border border-[#E5D7C3] bg-[#FAF6F0] p-3.5 space-y-1">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#7A5E40]">
                Backend Compute Runtime
              </dt>
              <dd className="font-mono text-[#533416]">
                {status.backend.provider} • {status.backend.serviceName} • Node {status.backend.nodeVersion} (
                {status.backend.environment})
                {status.backend.region ? ` • ${status.backend.region}` : ''}
                {status.backend.gitCommit ? ` • ${status.backend.gitCommit.slice(0, 7)}` : ''}
              </dd>
            </div>
            <div className="rounded-md border border-[#E5D7C3] bg-[#FAF6F0] p-3.5 space-y-1">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#7A5E40]">
                Allowed CORS Origins
              </dt>
              <dd className="font-mono text-[#533416] break-all">
                {status.frontend.allowedCorsOrigins.join(', ') || 'None configured'}
              </dd>
            </div>
            <div className="rounded-md border border-[#E5D7C3] bg-[#FAF6F0] p-3.5 space-y-1">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#7A5E40]">
                Session & Scalability Architecture
              </dt>
              <dd className="text-[#2A1B0C]">
                Stateless bearer JWT authentication with in-memory upload streaming (`multer.memoryStorage()`), externalized
                Supabase PostgreSQL, and private Supabase Storage buckets.
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
