import React, { useCallback, useEffect, useState } from 'react';
import { Check, Database, Shield, Trash2, UserCheck } from 'lucide-react';
import { ErrorBanner, SuccessBanner } from '../components/FeedbackStates';
import { LearnMore } from '../components/LearnMore';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL, apiRequest } from '../lib/api';
import { DemoStatusSummary } from '../types';

const RBAC_MATRIX = [
  { capability: 'View Overview & Cloud Telemetry', admin: true, manager: true, employee: true },
  { capability: 'Register, Edit, Transfer & Archive Assets', admin: true, manager: true, employee: false },
  { capability: 'Schedule & Complete Maintenance', admin: true, manager: true, employee: false },
  { capability: 'Upload & Delete Cloud Documents', admin: true, manager: true, employee: false },
  { capability: 'Download Assigned Asset Documents', admin: true, manager: true, employee: true },
  { capability: 'View Activity Audit Logs', admin: true, manager: true, employee: false },
  { capability: 'Manage Users, Roles & Departments', admin: true, manager: false, employee: false },
  { capability: 'Trigger & Restore Cloud Backups / Demo Data', admin: true, manager: false, employee: false },
];

export function SettingsPage() {
  const { user, permissions, refreshProfile } = useAuth();
  const isAdmin = Boolean(permissions?.canManageUsers);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [jobTitle, setJobTitle] = useState(user?.job_title || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [demoStatus, setDemoStatus] = useState<DemoStatusSummary | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);

  const loadDemoStatus = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await apiRequest<DemoStatusSummary>('/demo/status');
      setDemoStatus(res);
    } catch {
      // Non-blocking if unreachable
    }
  }, [isAdmin]);

  useEffect(() => {
    setFullName(user.full_name);
    setJobTitle(user.job_title || '');
  }, [user.full_name, user.job_title]);

  useEffect(() => {
    void loadDemoStatus();
  }, [loadDemoStatus]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: fullName.trim(),
          job_title: jobTitle.trim() || null,
        }),
      });
      await refreshProfile();
      setSuccess('Profile updated in cloud PostgreSQL.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadDemo = async () => {
    const confirmed = window.confirm(
      'Load the "TechNova Solutions" demonstration dataset?\n\nThis inserts 5 departments, 18 sample users, 42 assets, 18 maintenance records, chronological lifecycle events, and 6 real PDF files into Supabase Storage. All existing real records are preserved.'
    );
    if (!confirmed) return;

    setDemoBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ message: string }>('/demo/seed', { method: 'POST' });
      setSuccess(res.message);
      await loadDemoStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load demo dataset.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearDemo = async () => {
    const confirmed = window.confirm(
      'Remove ONLY the TechNova Solutions demo records?\n\nYour real user accounts, real assets, real departments, and real backups will NOT be affected.'
    );
    if (!confirmed) return;

    setDemoBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ message: string }>('/demo/clear', { method: 'DELETE' });
      setSuccess(res.message);
      await loadDemoStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove demo dataset.');
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900">Settings & Access Control</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage your profile, review server-enforced RBAC rules, and administer demonstration data.
        </p>
      </div>

      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}
      {error && <ErrorBanner message={error} />}

      <LearnMore
        title="What is Role-Based Access Control (RBAC)?"
        summary="Permissions are bound to organizational roles (Administrator, Asset Manager, Employee) and enforced on every REST API route."
        detail="Hiding buttons in the frontend alone is not security. Every protected AssetSphere API endpoint validates the Supabase JWT signature, fetches the user's authoritative role from PostgreSQL, and rejects unauthorized mutations with HTTP 403 Forbidden while logging the attempt to activity_logs."
      />

      {/* Admin-Only Demo Data Management */}
      {isAdmin && (
        <div className="enterprise-card p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Database className="h-4 w-4 text-navy-800" />
                Demonstration Dataset Management (TechNova Solutions)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Populate or safely remove identifiable demo records (`is_demo = TRUE`) without altering real organizational data.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={demoBusy || Boolean(demoStatus?.hasDemoData)}
                onClick={() => void handleLoadDemo()}
                className="btn-primary text-xs py-2 px-3.5"
              >
                <Database className="h-3.5 w-3.5" />
                {demoBusy ? 'Working...' : 'Load Demo Data'}
              </button>
              <button
                type="button"
                disabled={demoBusy || !demoStatus?.hasDemoData}
                onClick={() => void handleClearDemo()}
                className="btn-danger text-xs py-2 px-3.5"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Demo Data
              </button>
            </div>
          </div>

          {demoStatus && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-lg p-3.5 border border-slate-200 text-xs">
              <div>
                <span className="text-slate-500 block">Demo Status</span>
                <span className="font-semibold text-slate-900">
                  {demoStatus.hasDemoData ? 'Loaded in Supabase' : 'Not Loaded'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Demo Assets / Docs</span>
                <span className="font-semibold text-slate-900">
                  {demoStatus.counts.assets} assets • {demoStatus.counts.documents} PDFs
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Demo Maintenance / Events</span>
                <span className="font-semibold text-slate-900">
                  {demoStatus.counts.maintenanceRecords} tickets • {demoStatus.counts.lifecycleEvents} events
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Preserved Real Records</span>
                <span className="font-semibold text-emerald-700">
                  {demoStatus.realCounts.users} user(s) • {demoStatus.realCounts.assets} asset(s)
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="enterprise-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-navy-700" />
              My Account Profile
            </h2>
            {user && <StatusBadge value={user.role} />}
          </div>
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="label-text">Email Address</label>
              <input disabled value={user?.email || ''} className="input-field" />
            </div>
            <div>
              <label className="label-text">Full Name</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Job Title</label>
              <input
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="Cloud Systems Engineer"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Department</label>
              <input disabled value={user?.department_name || 'Unassigned'} className="input-field" />
            </div>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </div>

        <div className="enterprise-card p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Shield className="h-4 w-4 text-navy-700" />
            Cloud API & Security Posture
          </h2>
          <dl className="space-y-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-200/80">
              <dt className="text-slate-400 uppercase font-semibold">Connected REST API Endpoint</dt>
              <dd className="font-mono text-slate-800 mt-1 break-all">{API_BASE_URL}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-200/80">
              <dt className="text-slate-400 uppercase font-semibold">Access Mode</dt>
              <dd className="text-slate-700 mt-1">
                Direct Administrator access is enabled with no login screen. API requests operate under the default
                Administrator profile.
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-200/80">
              <dt className="text-slate-400 uppercase font-semibold">Administrator Onboarding</dt>
              <dd className="text-slate-700 mt-1">
                Administrators can promote users or assign departments in{' '}
                <span className="font-semibold">Departments → Users & Roles</span>.
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* RBAC Matrix */}
      <div className="enterprise-card overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Role-Based Access Control (RBAC) Matrix</h2>
          <p className="text-xs text-slate-500">Enforced server-side across all REST API routes</p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold uppercase">
              <tr>
                <th className="px-6 py-3 text-left">Capability</th>
                <th className="px-6 py-3 text-center">Administrator</th>
                <th className="px-6 py-3 text-center">Asset Manager</th>
                <th className="px-6 py-3 text-center">Employee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {RBAC_MATRIX.map((row) => (
                <tr key={row.capability}>
                  <td className="px-6 py-3 font-medium text-slate-800">{row.capability}</td>
                  <td className="px-6 py-3 text-center">
                    {row.admin ? <Check className="h-4 w-4 text-emerald-700 mx-auto" /> : '—'}
                  </td>
                  <td className="px-6 py-3 text-center">
                    {row.manager ? <Check className="h-4 w-4 text-emerald-700 mx-auto" /> : '—'}
                  </td>
                  <td className="px-6 py-3 text-center">
                    {row.employee ? <Check className="h-4 w-4 text-emerald-700 mx-auto" /> : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
