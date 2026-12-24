import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, DollarSign, Plus, Wrench } from 'lucide-react';
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from '../components/FeedbackStates';
import { LearnMore } from '../components/LearnMore';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatCurrency, formatDate } from '../lib/format';
import { Asset, MaintenanceRecord, MaintenanceStatus, MaintenanceType } from '../types';

interface MaintenanceResponse {
  records: MaintenanceRecord[];
  summary: {
    totalCost: number;
    upcomingCount: number;
    overdueCount: number;
    completedCount: number;
  };
}

export function MaintenancePage() {
  const { user: currentUser, permissions } = useAuth();
  const canManage = Boolean(permissions?.canManageMaintenance);

  const [data, setData] = useState<MaintenanceResponse | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'overdue' | 'completed'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [assetId, setAssetId] = useState('');
  const [title, setTitle] = useState('');
  const [maintenanceType, setMaintenanceType] = useState<MaintenanceType>('preventive');
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().slice(0, 10));
  const [cost, setCost] = useState('0');
  const [vendor, setVendor] = useState('');
  const [status, setStatus] = useState<MaintenanceStatus>('scheduled');
  const [notes, setNotes] = useState('');
  const [setAssetInMaintenance, setSetAssetInMaintenance] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filter === 'upcoming') params.set('filter', 'upcoming');
      else if (filter === 'overdue') params.set('filter', 'overdue');
      else if (filter === 'completed') params.set('status', 'completed');

      const [mRes, aRes] = await Promise.all([
        apiRequest<MaintenanceResponse>(`/maintenance?${params.toString()}`),
        apiRequest<{ assets: Asset[] }>('/assets'),
      ]);
      setData(mRes);
      setAssets(aRes.assets);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load maintenance schedule.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiRequest('/maintenance', {
        method: 'POST',
        body: JSON.stringify({
          asset_id: assetId,
          title: title.trim(),
          maintenance_type: maintenanceType,
          scheduled_date: scheduledDate,
          cost: Number(cost),
          vendor: vendor.trim() || null,
          status,
          notes: notes.trim() || null,
          set_asset_in_maintenance: setAssetInMaintenance,
        }),
      });
      setModalOpen(false);
      setTitle('');
      setNotes('');
      setCost('0');
      setVendor('');
      setSuccess('Maintenance record created and asset lifecycle updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create maintenance schedule.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusUpdate = async (record: MaintenanceRecord, nextStatus: MaintenanceStatus) => {
    try {
      await apiRequest(`/maintenance/${record.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setSuccess(`Maintenance "${record.title}" marked ${nextStatus.replace('_', ' ')}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update maintenance status.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Maintenance Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Schedule preventive servicing, monitor overdue tickets, and track maintenance costs.
          </p>
        </div>
        {canManage && (
          <button type="button" onClick={() => setModalOpen(true)} className="btn-primary">
            <Plus className="h-4 w-4" />
            Schedule Maintenance
          </button>
        )}
      </div>

      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}
      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {!canManage && currentUser && (
        <div className="rounded-md border border-[#CE7F20]/40 bg-[#EEDFC7]/60 px-4 py-2.5 text-xs text-[#533416]">
          Signed in as <strong>{currentUser.email}</strong> (<strong>Employee</strong> role). Scheduling or completing maintenance tickets requires <strong>Asset Manager</strong> or <strong>Administrator</strong> permissions. To report a sudden breakdown on an asset assigned to you, open that asset and click <strong>Put in Maintenance</strong>.
        </div>
      )}

      <LearnMore
        title="Understanding Maintenance Categories"
        summary="Preventive work avoids downtime; Corrective work repairs failures; Scheduled vs. Overdue tracks SLA timeliness."
        detail="Preventive maintenance consists of planned firmware updates, thermal cleanings, and battery load tests performed before failure occurs. Corrective maintenance restores failed or damaged hardware (such as PSU or drive replacements). Scheduled tasks are open tickets due in the future, whereas Overdue tasks have passed their scheduled_date without completion."
      />

      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Upcoming (30 Days)"
            value={data.summary.upcomingCount}
            icon={Clock}
            accent="navy"
          />
          <StatCard
            title="Overdue Maintenance"
            value={data.summary.overdueCount}
            icon={AlertTriangle}
            accent={data.summary.overdueCount > 0 ? 'rose' : 'emerald'}
          />
          <StatCard
            title="Completed Tickets"
            value={data.summary.completedCount}
            icon={CheckCircle2}
            accent="emerald"
          />
          <StatCard
            title="Cumulative Service Cost"
            value={formatCurrency(data.summary.totalCost)}
            icon={DollarSign}
            accent="amber"
          />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(['all', 'upcoming', 'overdue', 'completed'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              filter === tab
                ? 'bg-navy-800 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab === 'all'
              ? 'All Records'
              : tab === 'upcoming'
                ? 'Upcoming (30d)'
                : tab === 'overdue'
                  ? 'Overdue'
                  : 'Completed'}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Loading maintenance schedules..." />
      ) : !data || data.records.length === 0 ? (
        <EmptyState
          title="No maintenance records found"
          description="Create a preventive or corrective maintenance schedule to track service history."
        />
      ) : (
        <div className="enterprise-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Asset</th>
                  <th className="px-4 py-3 text-left">Maintenance Task</th>
                  <th className="px-4 py-3 text-left">Scheduled / Completed</th>
                  <th className="px-4 py-3 text-right">Cost</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <Link
                        to={`/assets/${rec.asset_id}`}
                        className="font-mono text-xs font-semibold text-navy-800 hover:underline"
                      >
                        {rec.asset_tag}
                      </Link>
                      <div className="text-xs text-slate-500">{rec.asset_name}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-slate-900">{rec.title}</p>
                      <p className="text-xs text-slate-500 capitalize">
                        {rec.maintenance_type} {rec.vendor ? `• ${rec.vendor}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-700">
                      <div>Due: {formatDate(rec.scheduled_date)}</div>
                      {rec.completed_date && (
                        <div className="text-emerald-700">Done: {formatDate(rec.completed_date)}</div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-right font-semibold text-slate-900">
                      {formatCurrency(rec.cost)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge value={rec.status} />
                        {rec.is_overdue && <StatusBadge value="overdue" />}
                      </div>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3.5 whitespace-nowrap text-right space-x-2">
                        {rec.status === 'scheduled' && (
                          <button
                            type="button"
                            onClick={() => void handleStatusUpdate(rec, 'in_progress')}
                            className="text-xs font-semibold text-amber-700 hover:underline"
                          >
                            Start
                          </button>
                        )}
                        {(rec.status === 'scheduled' || rec.status === 'in_progress') && (
                          <button
                            type="button"
                            onClick={() => void handleStatusUpdate(rec, 'completed')}
                            className="text-xs font-semibold text-emerald-700 hover:underline"
                          >
                            Mark Completed
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Schedule or Log Asset Maintenance"
        subtitle="Creates a maintenance task and optionally moves the asset into In Maintenance immediately."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="flex items-center justify-between rounded-md border border-[#E5D7C3] bg-[#FAF6F0] px-3 py-2 text-xs">
            <span className="text-[#533416] font-medium">Sudden breakdown or accidental damage?</span>
            <button
              type="button"
              onClick={() => {
                setMaintenanceType('corrective');
                setStatus('in_progress');
                setScheduledDate(new Date().toISOString().slice(0, 10));
                setSetAssetInMaintenance(true);
              }}
              className="font-semibold text-[#CE7F20] hover:text-[#533416]"
            >
              Apply Immediate Repair Preset
            </button>
          </div>
          <div>
            <label className="label-text">Asset *</label>
            <select
              required
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
              className="input-field"
            >
              <option value="">Select an asset...</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.asset_tag} — {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Maintenance Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Annual thermal paste & fan inspection"
              className="input-field"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label-text">Type *</label>
              <select
                value={maintenanceType}
                onChange={(e) => setMaintenanceType(e.target.value as MaintenanceType)}
                className="input-field"
              >
                <option value="preventive">Preventive</option>
                <option value="corrective">Corrective</option>
                <option value="inspection">Inspection</option>
                <option value="upgrade">Upgrade</option>
              </select>
            </div>
            <div>
              <label className="label-text">Status *</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as MaintenanceStatus)}
                className="input-field"
              >
                <option value="scheduled">Scheduled</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="label-text">Scheduled Date *</label>
              <input
                type="date"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Estimated / Actual Cost (USD)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="label-text">Service Vendor</label>
            <input
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              placeholder="Dell ProSupport / Internal IT"
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="input-field"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={setAssetInMaintenance}
              onChange={(e) => setSetAssetInMaintenance(e.target.checked)}
              className="rounded border-slate-300 text-navy-700"
            />
            <Wrench className="h-3.5 w-3.5 text-amber-600" />
            Set asset status to "In Maintenance" immediately
          </label>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Save Maintenance'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
