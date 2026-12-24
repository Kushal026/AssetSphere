import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cloud, Download, FileText, Trash2, Upload } from 'lucide-react';
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from '../components/FeedbackStates';
import { LearnMore } from '../components/LearnMore';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatBytes, formatDateTime } from '../lib/format';
import { Asset, AssetDocument, DocumentType } from '../types';

export function DocumentsPage() {
  const { permissions } = useAuth();
  const canUpload = Boolean(permissions?.canUploadDocuments);

  const [documents, setDocuments] = useState<AssetDocument[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [typeFilter, setTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Upload modal
  const [modalOpen, setModalOpen] = useState(false);
  const [assetId, setAssetId] = useState('');
  const [docType, setDocType] = useState<DocumentType>('invoice');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = typeFilter ? `?document_type=${encodeURIComponent(typeFilter)}` : '';
      const [docsRes, assetsRes] = await Promise.all([
        apiRequest<{ documents: AssetDocument[] }>(`/documents${qs}`),
        apiRequest<{ assets: Asset[] }>('/assets'),
      ]);
      setDocuments(docsRes.documents);
      setAssets(assetsRes.assets);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cloud documents.');
    } finally {
      setLoading(false);
    }
  }, [typeFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !assetId) return;
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('asset_id', assetId);
      formData.append('document_type', docType);
      formData.append('title', title.trim() || file.name);
      formData.append('file', file);

      await apiRequest('/documents', {
        method: 'POST',
        body: formData,
      });

      setModalOpen(false);
      setTitle('');
      setFile(null);
      setSuccess('File uploaded directly to Supabase Cloud Object Storage (bucket: asset-documents).');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (doc: AssetDocument) => {
    try {
      const res = await apiRequest<{ signedUrl: string }>(`/documents/${doc.id}/download`);
      window.open(res.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to obtain signed cloud URL.');
    }
  };

  const handleDelete = async (doc: AssetDocument) => {
    try {
      await apiRequest(`/documents/${doc.id}`, { method: 'DELETE' });
      setSuccess(`Deleted "${doc.title}" from cloud object storage and PostgreSQL metadata.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete cloud document.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Cloud Document Storage</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Invoices, warranties, maintenance reports, and photos stored in Supabase Object Storage—never local disk.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="input-field w-48"
          >
            <option value="">All Document Types</option>
            <option value="invoice">Invoice</option>
            <option value="warranty">Warranty</option>
            <option value="maintenance_report">Maintenance Report</option>
            <option value="image">Asset Image</option>
            <option value="other">Other</option>
          </select>
          {canUpload && (
            <button type="button" onClick={() => setModalOpen(true)} className="btn-primary">
              <Upload className="h-4 w-4" />
              Upload Document
            </button>
          )}
        </div>
      </div>

      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}
      {error && <ErrorBanner message={error} onRetry={loadData} />}

      <LearnMore
        title="What is Cloud Object Storage?"
        summary="Files are stored as objects in a private Supabase Storage bucket rather than on the backend application server's local disk."
        detail="Storing binary files on a web server's local filesystem prevents horizontal scaling and risks permanent file loss on container restarts. AssetSphere buffers uploads in memory, streams them to Supabase Object Storage, stores only metadata and storage_path in PostgreSQL, and issues short-lived (120s) signed URLs for authorized downloads."
      />

      {loading ? (
        <LoadingState label="Querying document metadata and cloud storage references..." />
      ) : documents.length === 0 ? (
        <EmptyState
          title="No documents in cloud storage"
          description="Upload asset invoices, warranty PDFs, or inspection reports to store them securely in Supabase Storage."
        />
      ) : (
        <div className="enterprise-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Document</th>
                  <th className="px-4 py-3 text-left">Linked Asset</th>
                  <th className="px-4 py-3 text-left">Cloud Storage Path</th>
                  <th className="px-4 py-3 text-right">Size</th>
                  <th className="px-4 py-3 text-left">Uploaded</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <FileText className="h-4 w-4 text-navy-700 shrink-0" />
                        <div>
                          <p className="font-medium text-slate-900">{doc.title}</p>
                          <p className="text-xs text-slate-500">
                            {doc.document_type.replace('_', ' ')} • {doc.file_name}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <Link
                        to={`/assets/${doc.asset_id}`}
                        className="font-mono text-xs font-semibold text-navy-800 hover:underline"
                      >
                        {doc.asset_tag}
                      </Link>
                      <div className="text-xs text-slate-500">{doc.asset_name}</div>
                    </td>
                    <td className="px-4 py-3.5 max-w-xs">
                      <div className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded truncate max-w-full">
                        <Cloud className="h-3 w-3 text-navy-600 shrink-0" />
                        {doc.storage_bucket}/{doc.storage_path}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-right text-xs font-medium text-slate-700">
                      {formatBytes(doc.size_bytes)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-500">
                      <div>{doc.uploaded_by_name || 'System'}</div>
                      <div>{formatDateTime(doc.created_at)}</div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => void handleDownload(doc)}
                        className="btn-secondary text-xs py-1 px-2.5"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Open
                      </button>
                      {canUpload && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(doc)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          title="Delete from cloud storage"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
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
        title="Upload Document to Cloud Storage"
        subtitle="Files stream in-memory via the stateless API directly to the private Supabase Storage bucket."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleUpload} className="space-y-4">
          <div>
            <label className="label-text">Asset *</label>
            <select
              required
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
              className="input-field"
            >
              <option value="">Select asset...</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.asset_tag} — {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Document Type *</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as DocumentType)}
              className="input-field"
            >
              <option value="invoice">Invoice</option>
              <option value="warranty">Warranty Certificate</option>
              <option value="maintenance_report">Maintenance Report</option>
              <option value="image">Asset Photograph</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="label-text">Document Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Q1 Procurement Invoice #INV-409"
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">File (Max 10 MB) *</label>
            <input
              type="file"
              required
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="text-xs text-slate-600 w-full file:mr-3 file:rounded-lg file:border-0 file:bg-navy-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-navy-800 hover:file:bg-navy-100"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={uploading || !file} className="btn-primary">
              {uploading ? 'Uploading...' : 'Upload to Supabase'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
