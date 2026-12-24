import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Download, FileText, TrendingDown, Upload, Wrench } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorBanner, LoadingState, SuccessBanner } from '../components/FeedbackStates';
import { LearnMore } from '../components/LearnMore';
import { ReportBreakdownModal } from '../components/ReportBreakdownModal';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatBytes, formatCurrency, formatDate, formatDateTime } from '../lib/format';
import { Asset, AssetDocument, DocumentType, LifecycleEvent, MaintenanceRecord } from '../types';

interface AssetDetailResponse {
  asset: Asset;
  lifecycleEvents: LifecycleEvent[];
  maintenanceRecords: MaintenanceRecord[];
  documents: AssetDocument[];
}

export function AssetDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user: currentUser, permissions } = useAuth();
  const canManage = Boolean(permissions?.canManageAssets);

  const [data, setData] = useState<AssetDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [returningActive, setReturningActive] = useState(false);

  // Quick upload state
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState<DocumentType>('invoice');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AssetDetailResponse>(`/assets/${id}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load asset details.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !docFile) return;
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('asset_id', id);
      formData.append('document_type', docType);
      formData.append('title', docTitle.trim() || docFile.name);
      formData.append('file', docFile);

      await apiRequest('/documents', {
        method: 'POST',
        body: formData,
      });

      setDocTitle('');
      setDocFile(null);
      setSuccess('Document uploaded directly to Supabase Cloud Object Storage.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (docId: string) => {
    try {
      const res = await apiRequest<{ signedUrl: string }>(`/documents/${docId}/download`);
      window.open(res.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate signed cloud URL.');
    }
  };

  const handleReturnToActive = async () => {
    if (!data) return;
    setReturningActive(true);
    setError(null);
    try {
      const openTicket = data.maintenanceRecords.find((m) => m.status === 'in_progress');
      if (openTicket) {
        await apiRequest(`/maintenance/${openTicket.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'completed' }),
        });
      } else {
        await apiRequest(`/assets/${data.asset.id}/archive`, {
          method: 'POST',
          body: JSON.stringify({ status: 'active', notes: 'Returned to active operational service' }),
        });
      }
      setSuccess(`Asset ${data.asset.asset_tag} returned to Active status.`);
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to return asset to active status.');
    } finally {
      setReturningActive(false);
    }
  };

  if (loading) return <LoadingState label="Loading asset dossier, depreciation schedule, and cloud documents..." />;
  if (error && !data) return <ErrorBanner message={error} onRetry={loadDetail} />;
  if (!data) return null;

  const { asset, lifecycleEvents, maintenanceRecords, documents } = data;
  const dep = asset.depreciation;
  const canReportBreakdown =
    asset.status === 'active' && (canManage || asset.assigned_user_id === currentUser?.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <Link to="/assets" className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-700 hover:underline mb-2">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Asset Registry
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{asset.name}</h1>
            <span className="font-mono text-xs font-semibold rounded-md bg-navy-50 text-navy-800 px-2.5 py-1">
              {asset.asset_tag}
            </span>
            <StatusBadge value={asset.status} />
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {asset.manufacturer} {asset.model} • Serial:{' '}
            <span className="font-mono">{asset.serial_number}</span>
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          {canReportBreakdown && (
            <button
              type="button"
              onClick={() => setBreakdownOpen(true)}
              className="btn-secondary"
            >
              <Wrench className="h-3.5 w-3.5 text-[#CE7F20]" />
              Put in Maintenance
            </button>
          )}
          {canManage && asset.status === 'in_maintenance' && (
            <button
              type="button"
              disabled={returningActive}
              onClick={() => void handleReturnToActive()}
              className="btn-primary"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {returningActive ? 'Updating...' : 'Complete & Return to Active'}
            </button>
          )}
        </div>
      </div>

      <ReportBreakdownModal
        asset={breakdownOpen ? asset : null}
        canSetCostAndVendor={canManage}
        onClose={() => setBreakdownOpen(false)}
        onSubmitted={async () => {
          setSuccess(`Asset ${asset.asset_tag} moved to In Maintenance and repair ticket opened.`);
          await loadDetail();
        }}
      />

      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}
      {error && <ErrorBanner message={error} onRetry={loadDetail} />}

      <LearnMore
        title="What is asset depreciation?"
        summary="Depreciation allocates an asset's purchase cost across its useful operational life to estimate its current accounting book value."
        detail="AssetSphere uses Straight-Line Depreciation: Annual Depreciation = (Original Purchase Cost − Residual Salvage Value) ÷ Useful Life (Years). Book value decreases evenly each year until reaching the residual value."
      />

      {/* Metadata & Ownership Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="enterprise-card p-6 lg:col-span-2 grid grid-cols-2 sm:grid-cols-3 gap-5 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Category</p>
            <p className="mt-1 font-medium text-slate-900">{asset.category}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Hardware classification</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Department</p>
            <p className="mt-1 font-medium text-slate-900">{asset.department_name || 'Unassigned'}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Cost-center ownership</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Assigned To</p>
            <p className="mt-1 font-medium text-slate-900">{asset.assigned_user_name || 'Unassigned'}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Custodian employee</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Purchase Date</p>
            <p className="mt-1 font-medium text-slate-900">{formatDate(asset.purchase_date)}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Start of depreciation</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Warranty Expiry</p>
            <p className="mt-1 font-medium text-slate-900">{formatDate(asset.warranty_expiry)}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Vendor coverage end date</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Vendor</p>
            <p className="mt-1 font-medium text-slate-900">{asset.vendor_name || '—'}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Procurement supplier</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Location</p>
            <p className="mt-1 font-medium text-slate-900">{asset.location || '—'}</p>
          </div>
          <div className="col-span-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Notes</p>
            <p className="mt-1 text-slate-700">{asset.notes || 'No notes recorded.'}</p>
          </div>
        </div>

        {/* Straight-Line Depreciation Card */}
        <div className="enterprise-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <TrendingDown className="h-4 w-4 text-navy-700" />
              Straight-Line Depreciation
            </h2>
            <span className="text-xs font-medium text-slate-500">{dep.usefulLifeYears} yr life</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-slate-500">Original Cost</p>
              <p className="mt-1 text-base font-bold text-slate-900">{formatCurrency(dep.purchaseCost)}</p>
            </div>
            <div className="rounded-lg bg-navy-50 p-3">
              <p className="text-navy-700">Current Book Value</p>
              <p className="mt-1 text-base font-bold text-navy-900">{formatCurrency(dep.currentBookValue)}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-slate-500">Annual Depreciation</p>
              <p className="mt-1 font-semibold text-slate-900">{formatCurrency(dep.annualDepreciation)}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-slate-500">Residual Value</p>
              <p className="mt-1 font-semibold text-slate-900">{formatCurrency(dep.residualValue)}</p>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">Formula Breakdown</p>
            <p className="font-mono text-slate-700">
              ({formatCurrency(dep.purchaseCost)} − {formatCurrency(dep.residualValue)}) ÷ {dep.usefulLifeYears} yrs ={' '}
              <strong>{formatCurrency(dep.annualDepreciation)}/yr</strong>
            </p>
            <p>
              Accumulated ({dep.elapsedYears} yrs): <strong>{formatCurrency(dep.accumulatedDepreciation)}</strong>
            </p>
          </div>
          <div>
            <div className="flex justify-between text-xs text-slate-500 mb-1">
              <span>Depreciated ({dep.depreciationPercent}%)</span>
              <span>{dep.elapsedYears} yrs elapsed</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-navy-700 rounded-full transition-all"
                style={{ width: `${dep.depreciationPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Depreciation Schedule Curve & Table */}
      <div className="enterprise-card p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-1">Depreciation Schedule</h2>
        <p className="text-xs text-slate-500 mb-4">
          Projected book value curve across the {dep.usefulLifeYears}-year useful life
        </p>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dep.schedule}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFE4D2" vertical={false} />
                <XAxis dataKey="year" tickFormatter={(v) => `Yr ${v}`} tick={{ fontSize: 12, fill: '#6E5943' }} />
                <YAxis tickFormatter={(v) => `$${v}`} tick={{ fontSize: 12, fill: '#6E5943' }} />
                <Tooltip formatter={(val: number) => formatCurrency(val)} />
                <Area
                  type="monotone"
                  dataKey="endingValue"
                  name="Ending Book Value"
                  stroke="#533416"
                  fill="#EEDFC7"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold uppercase">
                <tr>
                  <th className="px-3 py-2 text-left">Year</th>
                  <th className="px-3 py-2 text-right">Start Value</th>
                  <th className="px-3 py-2 text-right">Annual Dep.</th>
                  <th className="px-3 py-2 text-right">End Book Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dep.schedule.map((row) => (
                  <tr key={row.year}>
                    <td className="px-3 py-2 font-medium text-slate-900">Year {row.year}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(row.beginningValue)}</td>
                    <td className="px-3 py-2 text-right text-amber-700">
                      -{formatCurrency(row.annualDepreciation)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-navy-900">
                      {formatCurrency(row.endingValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Cloud Documents + Lifecycle & Maintenance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cloud Object Storage Documents */}
        <div className="enterprise-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <FileText className="h-4 w-4 text-navy-700" />
              Cloud Documents ({documents.length})
            </h2>
            <span className="text-[11px] font-mono text-slate-400">Supabase Object Storage</span>
          </div>

          {canManage && (
            <form onSubmit={handleUpload} className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Document title (e.g. Purchase Invoice)"
                  className="input-field"
                />
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as DocumentType)}
                  className="input-field"
                >
                  <option value="invoice">Invoice</option>
                  <option value="warranty">Warranty</option>
                  <option value="maintenance_report">Maintenance Report</option>
                  <option value="image">Asset Image</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <input
                  type="file"
                  required
                  onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  className="text-xs text-slate-600 flex-1 file:mr-3 file:rounded-lg file:border-0 file:bg-navy-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-navy-800 hover:file:bg-navy-100"
                />
                <button type="submit" disabled={uploading || !docFile} className="btn-primary text-xs">
                  <Upload className="h-3.5 w-3.5" />
                  {uploading ? 'Uploading...' : 'Upload to Cloud'}
                </button>
              </div>
            </form>
          )}

          {documents.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No documents uploaded for this asset yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {documents.map((doc) => (
                <div key={doc.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{doc.title}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {doc.document_type.replace('_', ' ')} • {formatBytes(doc.size_bytes)} •{' '}
                      {formatDateTime(doc.created_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownload(doc.id)}
                    className="btn-secondary text-xs py-1.5 px-3 shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Signed URL
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Chronological Lifecycle Timeline */}
        <div className="enterprise-card p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Lifecycle History</h2>
          {lifecycleEvents.length === 0 ? (
            <p className="text-sm text-slate-500">No lifecycle events recorded.</p>
          ) : (
            <div className="space-y-4 max-h-96 overflow-y-auto pr-1">
              {lifecycleEvents.map((ev) => (
                <div key={ev.id} className="relative pl-5 border-l-2 border-navy-200 pb-2">
                  <span className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-navy-700" />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-navy-800">
                      {ev.event_type.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[11px] text-slate-400">{formatDateTime(ev.created_at)}</span>
                  </div>
                  {ev.notes && <p className="text-xs text-slate-700 mt-1">{ev.notes}</p>}
                  {(ev.to_user_name || ev.to_department_name) && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Assigned: {ev.to_user_name || 'Unassigned'} ({ev.to_department_name || 'No dept'})
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {maintenanceRecords.length > 0 && (
            <div className="pt-4 border-t border-slate-100">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-3">
                <Wrench className="h-3.5 w-3.5" /> Maintenance History
              </h3>
              <div className="space-y-2">
                {maintenanceRecords.map((m) => (
                  <div key={m.id} className="flex items-center justify-between text-xs bg-slate-50 rounded-lg px-3 py-2">
                    <div>
                      <span className="font-medium text-slate-800">{m.title}</span>
                      <span className="text-slate-400 ml-2">{formatDate(m.scheduled_date)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-700">{formatCurrency(m.cost)}</span>
                      <StatusBadge value={m.is_overdue ? 'overdue' : m.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
