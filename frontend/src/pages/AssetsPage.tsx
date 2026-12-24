import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowUpDown,
  ArrowRightLeft,
  Eye,
  Pencil,
  Plus,
  Search,
  Wrench,
} from 'lucide-react';
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from '../components/FeedbackStates';
import { Modal } from '../components/Modal';
import { ReportBreakdownModal } from '../components/ReportBreakdownModal';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatCurrency, formatDate } from '../lib/format';
import { Asset, AssetStatus, Department, UserProfile } from '../types';

const CATEGORIES = [
  'Laptop',
  'Desktop',
  'Server',
  'Networking',
  'Machinery',
  'Peripheral',
  'Infrastructure',
  'Other',
];

interface AssetFormState {
  asset_tag: string;
  name: string;
  category: string;
  model: string;
  manufacturer: string;
  serial_number: string;
  purchase_date: string;
  purchase_cost: string;
  vendor_name: string;
  vendor_contact: string;
  warranty_expiry: string;
  useful_life_years: string;
  residual_value: string;
  status: AssetStatus;
  location: string;
  assigned_user_id: string;
  department_id: string;
  notes: string;
}

const emptyForm = (): AssetFormState => ({
  asset_tag: '',
  name: '',
  category: 'Laptop',
  model: '',
  manufacturer: '',
  serial_number: '',
  purchase_date: new Date().toISOString().slice(0, 10),
  purchase_cost: '0',
  vendor_name: '',
  vendor_contact: '',
  warranty_expiry: '',
  useful_life_years: '5',
  residual_value: '0',
  status: 'active',
  location: '',
  assigned_user_id: '',
  department_id: '',
  notes: '',
});

export function AssetsPage() {
  const { user: currentUser, permissions } = useAuth();
  const canManage = Boolean(permissions?.canManageAssets);
  const [searchParams, setSearchParams] = useSearchParams();

  const [assets, setAssets] = useState<Asset[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Filters & sorting (initialized from URL query params for chart drill-down)
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [categoryFilter, setCategoryFilter] = useState(searchParams.get('category') || '');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [departmentFilter, setDepartmentFilter] = useState(searchParams.get('department_id') || '');
  const [includeArchived, setIncludeArchived] = useState(searchParams.get('status') === 'archived');
  const [sortBy, setSortBy] = useState<string>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    const next = new URLSearchParams();
    if (searchQuery.trim()) next.set('q', searchQuery.trim());
    if (categoryFilter) next.set('category', categoryFilter);
    if (statusFilter) next.set('status', statusFilter);
    if (departmentFilter) next.set('department_id', departmentFilter);
    setSearchParams(next, { replace: true });
  }, [searchQuery, categoryFilter, statusFilter, departmentFilter, setSearchParams]);

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [form, setForm] = useState<AssetFormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Transfer modal
  const [transferAsset, setTransferAsset] = useState<Asset | null>(null);
  const [transferUserId, setTransferUserId] = useState('');
  const [transferDeptId, setTransferDeptId] = useState('');
  const [transferLocation, setTransferLocation] = useState('');
  const [transferNotes, setTransferNotes] = useState('');

  // Sudden breakdown / immediate maintenance modal
  const [breakdownAsset, setBreakdownAsset] = useState<Asset | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (categoryFilter) params.set('category', categoryFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (departmentFilter) params.set('department_id', departmentFilter);
      if (includeArchived) params.set('include_archived', 'true');
      params.set('sort_by', sortBy);
      params.set('sort_dir', sortDir);

      const [assetsRes, deptsRes, usersRes] = await Promise.all([
        apiRequest<{ assets: Asset[] }>(`/assets?${params.toString()}`),
        apiRequest<{ departments: Department[] }>('/departments'),
        apiRequest<{ users: UserProfile[] }>('/users'),
      ]);

      setAssets(assetsRes.assets);
      setDepartments(deptsRes.departments);
      setUsers(usersRes.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load asset registry.');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, categoryFilter, statusFilter, departmentFilter, includeArchived, sortBy, sortDir]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleSort = (field: string) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
  };

  const openCreateModal = () => {
    setEditingAsset(null);
    setForm(emptyForm());
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (asset: Asset) => {
    setEditingAsset(asset);
    setForm({
      asset_tag: asset.asset_tag,
      name: asset.name,
      category: asset.category,
      model: asset.model,
      manufacturer: asset.manufacturer,
      serial_number: asset.serial_number,
      purchase_date: asset.purchase_date.slice(0, 10),
      purchase_cost: String(asset.purchase_cost),
      vendor_name: asset.vendor_name || '',
      vendor_contact: asset.vendor_contact || '',
      warranty_expiry: asset.warranty_expiry ? asset.warranty_expiry.slice(0, 10) : '',
      useful_life_years: String(asset.useful_life_years),
      residual_value: String(asset.residual_value),
      status: asset.status,
      location: asset.location || '',
      assigned_user_id: asset.assigned_user_id || '',
      department_id: asset.department_id || '',
      notes: asset.notes || '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        asset_tag: form.asset_tag.trim(),
        name: form.name.trim(),
        category: form.category,
        model: form.model.trim(),
        manufacturer: form.manufacturer.trim(),
        serial_number: form.serial_number.trim(),
        purchase_date: form.purchase_date,
        purchase_cost: Number(form.purchase_cost),
        vendor_name: form.vendor_name.trim() || null,
        vendor_contact: form.vendor_contact.trim() || null,
        warranty_expiry: form.warranty_expiry || null,
        useful_life_years: Number(form.useful_life_years),
        residual_value: Number(form.residual_value),
        status: form.status,
        location: form.location.trim() || null,
        assigned_user_id: form.assigned_user_id || null,
        department_id: form.department_id || null,
        notes: form.notes.trim() || null,
      };

      if (editingAsset) {
        await apiRequest(`/assets/${editingAsset.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setSuccess(`Asset ${payload.asset_tag} updated successfully.`);
      } else {
        await apiRequest('/assets', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccess(`Asset ${payload.asset_tag} registered in cloud database.`);
      }

      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save asset.');
    } finally {
      setSaving(false);
    }
  };

  const openTransferModal = (asset: Asset) => {
    setTransferAsset(asset);
    setTransferUserId(asset.assigned_user_id || '');
    setTransferDeptId(asset.department_id || '');
    setTransferLocation(asset.location || '');
    setTransferNotes('');
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferAsset) return;
    setSaving(true);
    try {
      await apiRequest(`/assets/${transferAsset.id}/transfer`, {
        method: 'POST',
        body: JSON.stringify({
          assigned_user_id: transferUserId || null,
          department_id: transferDeptId || null,
          location: transferLocation.trim() || null,
          notes: transferNotes.trim() || undefined,
        }),
      });
      setSuccess(`Ownership / department transfer recorded for ${transferAsset.asset_tag}.`);
      setTransferAsset(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfer failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (asset: Asset) => {
    const nextStatus: AssetStatus = asset.status === 'archived' ? 'active' : 'archived';
    try {
      await apiRequest(`/assets/${asset.id}/archive`, {
        method: 'POST',
        body: JSON.stringify({
          status: nextStatus,
          notes: nextStatus === 'archived' ? 'Archived from Asset Registry' : 'Restored to active registry',
        }),
      });
      setSuccess(`Asset ${asset.asset_tag} marked as ${nextStatus}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archive operation failed.');
    }
  };

  const totalPortfolioBookValue = useMemo(
    () => assets.reduce((sum, a) => sum + (a.depreciation?.currentBookValue ?? 0), 0),
    [assets]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Asset Registry</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track enterprise hardware, serial numbers, ownership, warranty, and straight-line book value.
          </p>
        </div>
        {canManage && (
          <button type="button" onClick={openCreateModal} className="btn-primary">
            <Plus className="h-4 w-4" />
            Register Asset
          </button>
        )}
      </div>

      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}
      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {!canManage && currentUser && (
        <div className="rounded-md border border-[#CE7F20]/40 bg-[#EEDFC7]/60 px-4 py-2.5 text-xs text-[#533416]">
          Signed in as <strong>{currentUser.email}</strong> (<strong>Employee</strong> role). Creating, editing, or transferring assets requires <strong>Asset Manager</strong> or <strong>Administrator</strong> access. You can report sudden breakdowns on assets assigned to you.
        </div>
      )}

      {/* Search & Filters */}
      <div className="enterprise-card p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-center">
        <div className="md:col-span-2 relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tag, name, serial, model..."
            className="input-field pl-9"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="input-field"
        >
          <option value="">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field"
        >
          <option value="">All Active Statuses</option>
          <option value="active">Active</option>
          <option value="in_maintenance">In Maintenance</option>
          <option value="retired">Retired</option>
          <option value="archived">Archived</option>
        </select>
        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          className="input-field"
        >
          <option value="">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <div className="md:col-span-5 flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-slate-300 text-navy-700 focus:ring-navy-500"
            />
            Show archived assets
          </label>
          <span>
            Showing <strong>{assets.length}</strong> assets • Current Book Value:{' '}
            <strong className="text-slate-900">{formatCurrency(totalPortfolioBookValue)}</strong>
          </span>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Querying cloud asset registry..." />
      ) : assets.length === 0 ? (
        <EmptyState
          title="No matching assets found"
          description="Try clearing search filters or register a new enterprise asset."
          action={
            canManage ? (
              <button type="button" onClick={openCreateModal} className="btn-primary">
                <Plus className="h-4 w-4" />
                Register First Asset
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="enterprise-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">
                    <button type="button" onClick={() => toggleSort('asset_tag')} className="inline-flex items-center gap-1 hover:text-slate-800">
                      Asset ID <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-slate-800">
                      Asset / Model <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <button type="button" onClick={() => toggleSort('category')} className="inline-flex items-center gap-1 hover:text-slate-800">
                      Category <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">Assigned To / Dept</th>
                  <th className="px-4 py-3 text-right">
                    <button type="button" onClick={() => toggleSort('purchase_cost')} className="inline-flex items-center gap-1 hover:text-slate-800">
                      Book / Cost <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <button type="button" onClick={() => toggleSort('status')} className="inline-flex items-center gap-1 hover:text-slate-800">
                      Status <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {assets.map((asset) => (
                  <tr key={asset.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <Link
                        to={`/assets/${asset.id}`}
                        className="font-mono text-xs font-semibold text-navy-800 hover:underline"
                      >
                        {asset.asset_tag}
                      </Link>
                      <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                        SN: {asset.serial_number}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <Link to={`/assets/${asset.id}`} className="font-medium text-slate-900 hover:text-navy-700">
                        {asset.name}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {asset.manufacturer} {asset.model}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-700">
                      {asset.category}
                      <div className="text-[11px] text-slate-400">Bought {formatDate(asset.purchase_date)}</div>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <div className="font-medium text-slate-800">
                        {asset.assigned_user_name || 'Unassigned'}
                      </div>
                      <div className="text-slate-500">{asset.department_name || 'No department'}</div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-right">
                      <div className="font-semibold text-slate-900">
                        {formatCurrency(asset.depreciation.currentBookValue)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Orig: {formatCurrency(asset.purchase_cost)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <StatusBadge value={asset.status} />
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          to={`/assets/${asset.id}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-navy-800"
                          title="View details & depreciation"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                        {asset.status === 'active' &&
                          (canManage || asset.assigned_user_id === currentUser?.id) && (
                            <button
                              type="button"
                              onClick={() => setBreakdownAsset(asset)}
                              className="rounded-lg p-1.5 text-amber-700 hover:bg-[#EEDFC7]/70 hover:text-[#533416]"
                              title="Put in maintenance (sudden breakdown / repair)"
                            >
                              <Wrench className="h-4 w-4" />
                            </button>
                          )}
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(asset)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-navy-800"
                              title="Edit asset"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openTransferModal(asset)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-navy-800"
                              title="Transfer ownership or department"
                            >
                              <ArrowRightLeft className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleArchive(asset)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-rose-700"
                              title={asset.status === 'archived' ? 'Restore asset' : 'Archive asset'}
                            >
                              <Archive className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Register / Edit Asset Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingAsset ? `Edit Asset (${editingAsset.asset_tag})` : 'Register Enterprise Asset'}
        subtitle="Changes are persisted to Cloud PostgreSQL and recorded in the lifecycle audit trail."
      >
        {formError && <ErrorBanner message={formError} />}
        <form onSubmit={handleSaveAsset} className="space-y-4 mt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label-text">Asset Tag / ID *</label>
              <input
                required
                value={form.asset_tag}
                onChange={(e) => setForm({ ...form, asset_tag: e.target.value })}
                placeholder="AS-2026-001"
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="label-text">Asset Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="MacBook Pro 16 M3"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Category *</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="input-field"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Status *</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as AssetStatus })}
                className="input-field"
              >
                <option value="active">Active</option>
                <option value="in_maintenance">In Maintenance</option>
                <option value="retired">Retired</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div>
              <label className="label-text">Manufacturer *</label>
              <input
                required
                value={form.manufacturer}
                onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                placeholder="Apple / Dell / Cisco"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Model *</label>
              <input
                required
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                placeholder="PowerEdge R760"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Serial Number *</label>
              <input
                required
                value={form.serial_number}
                onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
                placeholder="SN-987654321"
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="label-text">Location</label>
              <input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="HQ Floor 4 / Rack B2"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Purchase Date *</label>
              <input
                type="date"
                required
                value={form.purchase_date}
                onChange={(e) => setForm({ ...form, purchase_date: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Purchase Cost (USD) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.purchase_cost}
                onChange={(e) => setForm({ ...form, purchase_cost: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Useful Life (Years) *</label>
              <input
                type="number"
                min="1"
                max="50"
                required
                value={form.useful_life_years}
                onChange={(e) => setForm({ ...form, useful_life_years: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Residual Value (USD) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.residual_value}
                onChange={(e) => setForm({ ...form, residual_value: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Vendor Name</label>
              <input
                value={form.vendor_name}
                onChange={(e) => setForm({ ...form, vendor_name: e.target.value })}
                placeholder="CDW Enterprise"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Warranty Expiration</label>
              <input
                type="date"
                value={form.warranty_expiry}
                onChange={(e) => setForm({ ...form, warranty_expiry: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Assigned Employee</label>
              <select
                value={form.assigned_user_id}
                onChange={(e) => setForm({ ...form, assigned_user_id: e.target.value })}
                className="input-field"
              >
                <option value="">Unassigned</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Department</label>
              <select
                value={form.department_id}
                onChange={(e) => setForm({ ...form, department_id: e.target.value })}
                className="input-field"
              >
                <option value="">No Department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label-text">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="input-field"
              placeholder="Hardware configuration, rack details, or procurement notes..."
            />
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : editingAsset ? 'Update Asset' : 'Register Asset'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Transfer Ownership Modal */}
      <Modal
        open={Boolean(transferAsset)}
        onClose={() => setTransferAsset(null)}
        title={`Transfer Asset (${transferAsset?.asset_tag || ''})`}
        subtitle="Records a chronological ownership and department transfer event."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleTransferSubmit} className="space-y-4">
          <div>
            <label className="label-text">New Assigned Employee</label>
            <select
              value={transferUserId}
              onChange={(e) => setTransferUserId(e.target.value)}
              className="input-field"
            >
              <option value="">Unassigned</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name} ({u.email})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">New Department</label>
            <select
              value={transferDeptId}
              onChange={(e) => setTransferDeptId(e.target.value)}
              className="input-field"
            >
              <option value="">No Department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Location</label>
            <input
              value={transferLocation}
              onChange={(e) => setTransferLocation(e.target.value)}
              className="input-field"
              placeholder="Building / Floor / Office"
            />
          </div>
          <div>
            <label className="label-text">Transfer Reason / Notes</label>
            <textarea
              rows={2}
              value={transferNotes}
              onChange={(e) => setTransferNotes(e.target.value)}
              className="input-field"
              placeholder="Employee onboarding, hardware reassignment, or dept relocation"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setTransferAsset(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Recording Transfer...' : 'Confirm Transfer'}
            </button>
          </div>
        </form>
      </Modal>

      <ReportBreakdownModal
        asset={breakdownAsset}
        canSetCostAndVendor={canManage}
        onClose={() => setBreakdownAsset(null)}
        onSubmitted={async (updated) => {
          setSuccess(`Asset ${updated.asset_tag} moved to In Maintenance and repair ticket opened.`);
          await loadData();
        }}
      />
    </div>
  );
}
