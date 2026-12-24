import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, Trash2, Users } from 'lucide-react';
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from '../components/FeedbackStates';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatCurrency } from '../lib/format';
import { Department, UserProfile, UserRole } from '../types';

export function DepartmentsPage() {
  const { permissions, user: currentUser } = useAuth();
  const isAdmin = Boolean(permissions?.canManageDepartments);

  const [tab, setTab] = useState<'departments' | 'users'>('departments');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Department Modal
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [costCenter, setCostCenter] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [deptRes, userRes] = await Promise.all([
        apiRequest<{ departments: Department[] }>('/departments'),
        apiRequest<{ users: UserProfile[] }>('/users'),
      ]);
      setDepartments(deptRes.departments);
      setUsers(userRes.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load departments and users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiRequest('/departments', {
        method: 'POST',
        body: JSON.stringify({
          name: deptName.trim(),
          code: deptCode.trim().toUpperCase(),
          cost_center: costCenter.trim() || null,
          description: deptDesc.trim() || null,
        }),
      });
      setDeptModalOpen(false);
      setDeptName('');
      setDeptCode('');
      setCostCenter('');
      setDeptDesc('');
      setSuccess('Department created successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create department.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDepartment = async (dept: Department) => {
    try {
      await apiRequest(`/departments/${dept.id}`, { method: 'DELETE' });
      setSuccess(`Department "${dept.name}" removed.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete department.');
    }
  };

  const handleUpdateUser = async (
    targetUser: UserProfile,
    updates: Partial<{ role: UserRole; department_id: string | null; is_active: boolean }>
  ) => {
    setError(null);
    try {
      await apiRequest(`/users/${targetUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      setSuccess(`Updated cloud access settings for ${targetUser.email}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Departments & Access Directory</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Organize cost centers, assign employees to departments, and enforce RBAC roles.
          </p>
        </div>
        {isAdmin && tab === 'departments' && (
          <button type="button" onClick={() => setDeptModalOpen(true)} className="btn-primary">
            <Plus className="h-4 w-4" />
            Add Department
          </button>
        )}
      </div>

      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}
      {error && <ErrorBanner message={error} onRetry={loadData} />}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('departments')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === 'departments'
              ? 'bg-navy-800 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Building2 className="h-4 w-4" />
          Departments ({departments.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === 'users'
              ? 'bg-navy-800 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Users className="h-4 w-4" />
          Users & Roles ({users.length})
        </button>
      </div>

      {loading ? (
        <LoadingState label="Loading organizational directory..." />
      ) : tab === 'departments' ? (
        departments.length === 0 ? (
          <EmptyState
            title="No departments configured"
            description="Create organizational departments to allocate assets and cost centers."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {departments.map((dept) => (
              <div key={dept.id} className="enterprise-card p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[11px] font-semibold rounded bg-navy-50 text-navy-800 px-2 py-0.5">
                        {dept.code}
                      </span>
                      <h3 className="mt-2 text-base font-semibold text-slate-900">{dept.name}</h3>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteDepartment(dept)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        title="Delete department"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {dept.description && <p className="mt-1.5 text-xs text-slate-500">{dept.description}</p>}
                </div>
                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-xs">
                  <div>
                    <p className="text-slate-400">Assets</p>
                    <p className="font-semibold text-slate-900">{dept.asset_count ?? 0}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Members</p>
                    <p className="font-semibold text-slate-900">{dept.member_count ?? 0}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Asset Value</p>
                    <p className="font-semibold text-slate-900">
                      {formatCurrency(dept.total_asset_cost ?? 0)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="enterprise-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Employee</th>
                  <th className="px-4 py-3 text-left">Department</th>
                  <th className="px-4 py-3 text-left">RBAC Role</th>
                  <th className="px-4 py-3 text-center">Assigned Assets</th>
                  <th className="px-4 py-3 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-slate-900">{u.full_name}</p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        {isAdmin ? (
                          <select
                            value={u.department_id || ''}
                            onChange={(e) =>
                              void handleUpdateUser(u, { department_id: e.target.value || null })
                            }
                            className="input-field py-1.5 text-xs max-w-[180px]"
                          >
                            <option value="">Unassigned</option>
                            {departments.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs text-slate-700">{u.department_name || 'Unassigned'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {isAdmin && !isSelf ? (
                          <select
                            value={u.role}
                            onChange={(e) =>
                              void handleUpdateUser(u, { role: e.target.value as UserRole })
                            }
                            className="input-field py-1.5 text-xs max-w-[160px]"
                          >
                            <option value="administrator">Administrator</option>
                            <option value="asset_manager">Asset Manager</option>
                            <option value="employee">Employee</option>
                          </select>
                        ) : (
                          <StatusBadge value={u.role} />
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center font-semibold text-slate-800">
                        {u.assigned_assets_count ?? 0}
                      </td>
                      <td className="px-4 py-3.5">
                        {isAdmin && !isSelf ? (
                          <button
                            type="button"
                            onClick={() => void handleUpdateUser(u, { is_active: !u.is_active })}
                            className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${
                              u.is_active
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            }`}
                          >
                            {u.is_active ? 'Active (Click to Disable)' : 'Disabled (Click to Enable)'}
                          </button>
                        ) : (
                          <StatusBadge value={u.is_active ? 'active' : 'archived'} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={deptModalOpen}
        onClose={() => setDeptModalOpen(false)}
        title="Create Department"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateDepartment} className="space-y-4">
          <div>
            <label className="label-text">Department Name *</label>
            <input
              required
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              placeholder="Cloud Engineering"
              className="input-field"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text">Code *</label>
              <input
                required
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value)}
                placeholder="ENG-CLD"
                className="input-field font-mono uppercase"
              />
            </div>
            <div>
              <label className="label-text">Cost Center</label>
              <input
                value={costCenter}
                onChange={(e) => setCostCenter(e.target.value)}
                placeholder="CC-1001"
                className="input-field font-mono"
              />
            </div>
          </div>
          <div>
            <label className="label-text">Description</label>
            <textarea
              rows={2}
              value={deptDesc}
              onChange={(e) => setDeptDesc(e.target.value)}
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setDeptModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Creating...' : 'Create Department'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
