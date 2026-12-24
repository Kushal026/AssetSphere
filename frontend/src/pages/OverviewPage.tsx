import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, ErrorBanner, LoadingState } from '../components/FeedbackStates';
import { LearnMore } from '../components/LearnMore';
import { StatusBadge } from '../components/StatusBadge';
import { apiRequest } from '../lib/api';
import { formatCurrency, formatDate, formatDateTime } from '../lib/format';
import { DashboardData } from '../types';

const STATUS_COLOR_MAP: Record<string, string> = {
  active: '#607938', // olive green
  in_maintenance: '#CE7F20', // warm ochre
  retired: '#533416', // deep espresso
  archived: '#C4B199', // warm taupe
};

export function OverviewPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [maintTab, setMaintTab] = useState<'upcoming' | 'overdue' | 'completed'>('upcoming');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardData>('/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading) return <LoadingState label="Querying live organizational asset telemetry..." />;
  if (error) return <ErrorBanner message={error} onRetry={loadDashboard} />;
  if (!data) return null;

  const { kpis, charts, maintenanceOverview, recentActivity, insights } = data;
  const depreciationPct =
    kpis.totalPurchaseValue > 0
      ? Math.round((kpis.totalAccumulatedDepreciation / kpis.totalPurchaseValue) * 1000) / 10
      : 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Enterprise Operations Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time portfolio inventory, straight-line asset valuation, maintenance readiness, and audit activity.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => void loadDashboard()} className="btn-secondary text-xs py-1.5 px-3">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <Link to="/assets" className="btn-primary text-xs py-1.5 px-3.5">
            Open Asset Registry
          </Link>
        </div>
      </div>

      <LearnMore
        title="Centralized Cloud Database Management"
        summary="All figures below are computed live from Supabase PostgreSQL across concurrent user sessions—never cached locally."
        detail="Storing inventory, valuation parameters, maintenance schedules, and audit logs in a single managed PostgreSQL database eliminates spreadsheet silos. Every registration, transfer, or repair immediately updates portfolio totals across all departments and devices."
      />

      {/* A. Compact Overview Statistics (7 metrics) */}
      <section aria-label="Overview statistics" className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        <Link
          to="/assets"
          className="enterprise-card p-4 hover:border-navy-300 transition block"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total Assets</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{kpis.totalRegisteredAssets}</p>
          <p className="mt-1 text-[11px] text-slate-500">Active + retired catalog</p>
        </Link>

        <Link
          to="/assets?status=active"
          className="enterprise-card p-4 hover:border-[#607938]/50 transition block"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">In Use</p>
          <p className="mt-1.5 text-2xl font-bold text-[#607938] tabular-nums">{kpis.assetsInUse}</p>
          <p className="mt-1 text-[11px] text-slate-500">Operational endpoints</p>
        </Link>

        <Link
          to="/assets?status=in_maintenance"
          className="enterprise-card p-4 hover:border-[#CE7F20]/50 transition block"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Maintenance</p>
          <p className="mt-1.5 text-2xl font-bold text-[#CE7F20] tabular-nums">{kpis.assetsUnderMaintenance}</p>
          <p className="mt-1 text-[11px] text-slate-500">In service or repair</p>
        </Link>

        <Link
          to="/assets?status=retired"
          className="enterprise-card p-4 hover:border-slate-300 transition block"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Retired</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-700 tabular-nums">{kpis.retiredAssets}</p>
          <p className="mt-1 text-[11px] text-slate-500">{kpis.archivedAssets} archived</p>
        </Link>

        <Link
          to="/maintenance"
          className="enterprise-card p-4 hover:border-navy-300 transition block"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Upcoming Maint.</p>
          <p className="mt-1.5 text-2xl font-bold text-navy-800 tabular-nums">{kpis.upcomingMaintenance}</p>
          <p className={`mt-1 text-[11px] ${kpis.overdueMaintenance > 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'}`}>
            {kpis.overdueMaintenance} overdue now
          </p>
        </Link>

        <div className="enterprise-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Purchase Value</p>
          <p className="mt-1.5 text-lg font-bold text-slate-900 tabular-nums truncate">
            {formatCurrency(kpis.totalPurchaseValue)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Original acquisition cost</p>
        </div>

        <div className="enterprise-card p-4 border-[#CE7F20]/45 bg-[#EEDFC7]/35">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#533416]">Current Est. Value</p>
          <p className="mt-1.5 text-lg font-bold text-[#533416] tabular-nums truncate">
            {formatCurrency(kpis.totalCurrentBookValue)}
          </p>
          <p className="mt-1 text-[11px] text-[#7A5E40]">{depreciationPct}% depreciated</p>
        </div>
      </section>

      {/* B. Asset Distribution (Category, Department, Status) */}
      <section aria-label="Asset distribution" className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Category */}
        <div className="enterprise-card p-5">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Assets by Category</h2>
            <p className="text-xs text-slate-500">Click any bar to filter the Asset Registry</p>
          </div>
          {charts.byCategory.length === 0 ? (
            <EmptyState title="No categories" description="Register assets or load demo data." />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.byCategory} margin={{ top: 8, right: 8, left: -18, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE4D2" vertical={false} />
                  <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#6E5943' }} interval={0} angle={-20} textAnchor="end" height={45} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6E5943' }} />
                  <Tooltip
                    formatter={(val: number) => [`${val} asset(s)`, 'Count']}
                    contentStyle={{ fontSize: '12px', borderRadius: '0.375rem', borderColor: '#DFC8A6' }}
                  />
                  <Bar
                    dataKey="count"
                    name="Assets"
                    fill="#533416"
                    radius={[3, 3, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.category) navigate(`/assets?category=${encodeURIComponent(entry.category)}`);
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Department */}
        <div className="enterprise-card p-5">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Assets by Department</h2>
            <p className="text-xs text-slate-500">Click a department bar to inspect its inventory</p>
          </div>
          {charts.byDepartment.length === 0 ? (
            <EmptyState title="No departments" description="Assign assets to departments." />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.byDepartment} margin={{ top: 8, right: 8, left: -18, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE4D2" vertical={false} />
                  <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#6E5943' }} interval={0} angle={-15} textAnchor="end" height={45} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6E5943' }} />
                  <Tooltip
                    formatter={(val: number) => [`${val} asset(s)`, 'Count']}
                    contentStyle={{ fontSize: '12px', borderRadius: '0.375rem', borderColor: '#DFC8A6' }}
                  />
                  <Bar
                    dataKey="count"
                    name="Assets"
                    fill="#607938"
                    radius={[3, 3, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.departmentId) {
                        navigate(`/assets?department_id=${encodeURIComponent(entry.departmentId)}`);
                      }
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Status */}
        <div className="enterprise-card p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Assets by Current Status</h2>
            <p className="text-xs text-slate-500">Operational lifecycle breakdown (click slice to filter)</p>
          </div>
          {charts.byStatus.length === 0 ? (
            <EmptyState title="No status data" description="No registered assets available." />
          ) : (
            <>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={charts.byStatus}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                      cursor="pointer"
                      onClick={(entry) => {
                        if (entry?.status) navigate(`/assets?status=${encodeURIComponent(entry.status)}`);
                      }}
                    >
                      {charts.byStatus.map((item) => (
                        <Cell key={item.status} fill={STATUS_COLOR_MAP[item.status] || '#64748b'} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: number, name: string) => [`${val} asset(s)`, name]}
                      contentStyle={{ fontSize: '12px', borderRadius: '0.5rem', borderColor: '#cbd5e1' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-100 text-xs">
                {charts.byStatus.map((s) => (
                  <button
                    key={s.status}
                    type="button"
                    onClick={() => navigate(`/assets?status=${encodeURIComponent(s.status)}`)}
                    className="inline-flex items-center gap-1.5 text-slate-700 hover:text-navy-800"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: STATUS_COLOR_MAP[s.status] || '#64748b' }}
                    />
                    <span>{s.label}</span>
                    <span className="font-semibold text-slate-900">({s.count})</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* C. Asset Value Analysis + F. Useful Insights */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="enterprise-card p-5 lg:col-span-2 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Asset Value Analysis by Category</h2>
              <p className="text-xs text-slate-500">
                Original acquisition cost compared to current straight-line book value (USD)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FAF6F0] rounded-md p-3 border border-[#E5D7C3] text-xs">
            <div>
              <span className="text-[#7A5E40] block">Total Acquisition Value</span>
              <span className="text-base font-bold text-[#533416] tabular-nums">
                {formatCurrency(kpis.totalPurchaseValue)}
              </span>
            </div>
            <div>
              <span className="text-[#7A5E40] block">Current Estimated Book Value</span>
              <span className="text-base font-bold text-[#607938] tabular-nums">
                {formatCurrency(kpis.totalCurrentBookValue)}
              </span>
            </div>
            <div>
              <span className="text-[#7A5E40] block">Accumulated Depreciation</span>
              <span className="text-base font-bold text-[#CE7F20] tabular-nums">
                -{formatCurrency(kpis.totalAccumulatedDepreciation)} ({depreciationPct}%)
              </span>
            </div>
          </div>

          {charts.byCategory.length > 0 && (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.byCategory} margin={{ top: 10, right: 12, left: 4, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE4D2" vertical={false} />
                  <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#6E5943' }} />
                  <YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`} tick={{ fontSize: 11, fill: '#6E5943' }} />
                  <Tooltip
                    formatter={(val: number, name: string) => [formatCurrency(val), name]}
                    contentStyle={{ fontSize: '12px', borderRadius: '0.375rem', borderColor: '#DFC8A6' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="purchaseValue"
                    name="Acquisition Value"
                    fill="#DFC8A6"
                    radius={[3, 3, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.category) navigate(`/assets?category=${encodeURIComponent(entry.category)}`);
                    }}
                  />
                  <Bar
                    dataKey="bookValue"
                    name="Current Book Value"
                    fill="#CE7F20"
                    radius={[3, 3, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.category) navigate(`/assets?category=${encodeURIComponent(entry.category)}`);
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* F. Useful Organizational Insights (Database-Derived) */}
        <div className="enterprise-card p-5 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">Operational Insights</h2>
            <p className="text-xs text-slate-500">Live flags derived from PostgreSQL records</p>
          </div>

          <div className="space-y-3 text-xs">
            {/* Overdue Maintenance */}
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between font-semibold text-slate-900">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className={`h-3.5 w-3.5 ${insights.overdueMaintenanceCount > 0 ? 'text-rose-600' : 'text-slate-400'}`} />
                  Overdue Maintenance
                </span>
                <span className={insights.overdueMaintenanceCount > 0 ? 'text-rose-700' : 'text-slate-500'}>
                  {insights.overdueMaintenanceCount}
                </span>
              </div>
              {insights.overdueMaintenance.length === 0 ? (
                <p className="text-slate-500 mt-1">No overdue maintenance tasks.</p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {insights.overdueMaintenance.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-2">
                      <Link to={`/assets/${m.asset_id}`} className="text-navy-800 hover:underline truncate">
                        <span className="font-mono">{m.asset_tag}</span> — {m.title}
                      </Link>
                      <span className="text-rose-700 shrink-0">{m.days_overdue}d late</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Expiring Warranties */}
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between font-semibold text-slate-900">
                <span>Warranties Expiring (60d)</span>
                <span className={insights.expiringWarrantiesCount > 0 ? 'text-amber-700' : 'text-slate-500'}>
                  {insights.expiringWarrantiesCount}
                </span>
              </div>
              {insights.expiringWarranties.length === 0 ? (
                <p className="text-slate-500 mt-1">No warranties expiring in the next 60 days.</p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {insights.expiringWarranties.map((w) => (
                    <li key={w.id} className="flex items-center justify-between gap-2">
                      <Link to={`/assets/${w.id}`} className="text-navy-800 hover:underline truncate">
                        <span className="font-mono">{w.asset_tag}</span> — {w.name}
                      </Link>
                      <span className="text-amber-700 shrink-0">{w.days_remaining}d left</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* High Maintenance Spend */}
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between font-semibold text-slate-900">
                <span>High Maintenance Spend</span>
                <span className="text-slate-700">{insights.highMaintenanceSpendCount}</span>
              </div>
              {insights.highMaintenanceSpend.length === 0 ? (
                <p className="text-slate-500 mt-1">No assets exceed maintenance spend thresholds.</p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {insights.highMaintenanceSpend.map((h) => (
                    <li key={h.asset_id} className="flex items-center justify-between gap-2">
                      <Link to={`/assets/${h.asset_id}`} className="text-navy-800 hover:underline truncate">
                        <span className="font-mono">{h.asset_tag}</span> — {h.name}
                      </Link>
                      <span className="font-semibold text-slate-800 shrink-0">
                        {formatCurrency(h.total_spend)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Approaching End of Useful Life */}
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between font-semibold text-slate-900">
                <span>Nearing End of Useful Life (&ge;80%)</span>
                <span className="text-slate-700">{insights.approachingEndOfLifeCount}</span>
              </div>
              {insights.approachingEndOfLife.length === 0 ? (
                <p className="text-slate-500 mt-1">All active assets are within primary useful life.</p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {insights.approachingEndOfLife.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-2">
                      <Link to={`/assets/${e.id}`} className="text-navy-800 hover:underline truncate">
                        <span className="font-mono">{e.asset_tag}</span> — {e.name}
                      </Link>
                      <span className="text-slate-600 shrink-0">{e.depreciationPercent}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* D. Maintenance Overview & E. Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Maintenance Overview */}
        <div className="enterprise-card overflow-hidden flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Maintenance Overview</h2>
              <p className="text-xs text-slate-500">
                Completed spend: <strong>{formatCurrency(kpis.totalMaintenanceSpend)}</strong> • Total committed:{' '}
                <strong>{formatCurrency(kpis.totalAllMaintenanceSpend)}</strong>
              </p>
            </div>
            <Link to="/maintenance" className="inline-flex items-center gap-1 text-xs font-semibold text-navy-800 hover:underline">
              Manage <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="flex border-b border-slate-200 bg-slate-50/70 px-5 pt-2 gap-4 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMaintTab('upcoming')}
              className={`pb-2 border-b-2 transition ${
                maintTab === 'upcoming'
                  ? 'border-navy-800 text-navy-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Upcoming ({kpis.upcomingMaintenance})
            </button>
            <button
              type="button"
              onClick={() => setMaintTab('overdue')}
              className={`pb-2 border-b-2 transition ${
                maintTab === 'overdue'
                  ? 'border-rose-700 text-rose-800'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Overdue ({kpis.overdueMaintenance})
            </button>
            <button
              type="button"
              onClick={() => setMaintTab('completed')}
              className={`pb-2 border-b-2 transition ${
                maintTab === 'completed'
                  ? 'border-emerald-700 text-emerald-800'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Recently Completed ({kpis.completedMaintenance})
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {maintTab === 'upcoming' &&
              (maintenanceOverview.upcomingList.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">No upcoming scheduled maintenance.</p>
              ) : (
                maintenanceOverview.upcomingList.map((m) => (
                  <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{m.title}</p>
                      <p className="text-slate-500 mt-0.5 truncate">
                        <Link to={`/assets/${m.asset_id}`} className="font-mono font-semibold text-navy-800 hover:underline">
                          {m.asset_tag}
                        </Link>{' '}
                        • {m.asset_name} • Due {formatDate(m.scheduled_date)}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <StatusBadge value={m.status} />
                      <div className="font-medium text-slate-700">{formatCurrency(m.cost)}</div>
                    </div>
                  </div>
                ))
              ))}

            {maintTab === 'overdue' &&
              (maintenanceOverview.overdueList.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">No overdue maintenance tasks.</p>
              ) : (
                maintenanceOverview.overdueList.map((m) => (
                  <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{m.title}</p>
                      <p className="text-slate-500 mt-0.5 truncate">
                        <Link to={`/assets/${m.asset_id}`} className="font-mono font-semibold text-navy-800 hover:underline">
                          {m.asset_tag}
                        </Link>{' '}
                        • {m.asset_name} • Due {formatDate(m.scheduled_date)}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <StatusBadge value="overdue" />
                      <div className="text-rose-700 font-medium">{m.days_overdue}d overdue</div>
                    </div>
                  </div>
                ))
              ))}

            {maintTab === 'completed' &&
              (maintenanceOverview.recentCompletedList.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">No completed maintenance history yet.</p>
              ) : (
                maintenanceOverview.recentCompletedList.map((m) => (
                  <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{m.title}</p>
                      <p className="text-slate-500 mt-0.5 truncate">
                        <Link to={`/assets/${m.asset_id}`} className="font-mono font-semibold text-navy-800 hover:underline">
                          {m.asset_tag}
                        </Link>{' '}
                        • {m.vendor || 'Internal IT'} • {formatDate(m.completed_date || m.scheduled_date)}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <StatusBadge value="completed" />
                      <div className="font-semibold text-slate-800">{formatCurrency(m.cost)}</div>
                    </div>
                  </div>
                ))
              ))}
          </div>
        </div>

        {/* E. Recent Activity Feed */}
        <div className="enterprise-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Audit Activity</h2>
              <p className="text-xs text-slate-500">Actor, operation, target resource, and timestamp</p>
            </div>
            <Link to="/logs" className="inline-flex items-center gap-1 text-xs font-semibold text-navy-800 hover:underline">
              All logs <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {recentActivity.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">No activity logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentActivity.slice(0, 7).map((log) => (
                <div key={log.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-semibold text-navy-800 bg-navy-50 px-1.5 py-0.5 rounded">
                        {log.action}
                      </span>
                      {log.asset_tag && (
                        <span className="font-mono text-slate-700 font-medium">{log.asset_tag}</span>
                      )}
                      {log.asset_name && (
                        <span className="text-slate-500 truncate max-w-[160px]">({log.asset_name})</span>
                      )}
                    </div>
                    <p className="text-slate-500 mt-1 truncate">
                      By <span className="font-medium text-slate-700">{log.actor_email || 'system'}</span> •{' '}
                      {formatDateTime(log.created_at)}
                    </p>
                  </div>
                  <StatusBadge value={log.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
