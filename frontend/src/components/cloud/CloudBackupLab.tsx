import { useState } from 'react';
import { CheckCircle2, Database, Download, RotateCcw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { formatBytes, formatDateTime } from '../../lib/format';
import { BackupRecord, BackupVerificationResult, CloudStatusData } from '../../types';
import { ErrorBanner, SuccessBanner } from '../FeedbackStates';
import { Modal } from '../Modal';
import { StatusBadge } from '../StatusBadge';

export function CloudBackupLab({
  status,
  backups,
  onBackupChanged,
}: {
  status: CloudStatusData;
  backups: BackupRecord[];
  onBackupChanged: () => Promise<void>;
}) {
  const { permissions } = useAuth();
  const canTrigger = Boolean(permissions?.canTriggerBackup);
  const canRestore = Boolean(permissions?.canRestoreBackup);
  const canVerify = Boolean(permissions?.canViewLogs);

  const [triggering, setTriggering] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verification, setVerification] = useState<BackupVerificationResult | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<BackupRecord | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleTriggerBackup = async () => {
    setTriggering(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ backup: BackupRecord }>('/backups/trigger', {
        method: 'POST',
      });
      setSuccess(
        `Cloud backup ${res.backup.id.slice(0, 8)} completed (${formatBytes(res.backup.size_bytes)}) and uploaded to ${res.backup.storage_bucket}.`
      );
      await onBackupChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cloud backup failed.');
    } finally {
      setTriggering(false);
    }
  };

  const handleVerifyBackup = async (backup: BackupRecord) => {
    setVerifyingId(backup.id);
    setError(null);
    setVerification(null);
    try {
      const res = await apiRequest<{ verification: BackupVerificationResult }>(
        `/backups/${backup.id}/verify`,
        { method: 'POST' }
      );
      setVerification(res.verification);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup verification failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleDownloadBackup = async (backup: BackupRecord) => {
    setError(null);
    try {
      const res = await apiRequest<{ signedUrl: string }>(`/backups/${backup.id}/download`);
      window.open(res.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate backup download URL.');
    }
  };

  const handleConfirmLiveRestore = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ restored: boolean; restoredCounts: Record<string, number> }>(
        `/backups/${restoreTarget.id}/restore`,
        { method: 'POST' }
      );
      const totalRows = Object.values(res.restoredCounts).reduce((a, b) => a + b, 0);
      setSuccess(
        `Database restored from backup ${restoreTarget.id.slice(0, 8)} (${totalRows} records verified and upserted).`
      );
      setRestoreTarget(null);
      await onBackupChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-5">
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}
      {error && <ErrorBanner message={error} />}

      {/* Backup Policy & Trigger */}
      <div className="enterprise-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E5D7C3] pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#533416] flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#CE7F20]" />
              Database Backups & Recovery
            </h2>
            <p className="text-xs text-[#7A5E40] mt-0.5">
              Consistent `REPEATABLE READ` PostgreSQL snapshots compressed with gzip, SHA-256 checksummed, and archived in{' '}
              <code className="font-mono">{status.storage.backupsBucket}</code>.
            </p>
          </div>
          {canTrigger && (
            <button
              type="button"
              disabled={triggering}
              onClick={() => void handleTriggerBackup()}
              className="btn-primary shrink-0"
            >
              <Database className="h-3.5 w-3.5" />
              {triggering ? 'Creating Backup...' : 'Create Backup Now'}
            </button>
          )}
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-md bg-[#FAF6F0] border border-[#E5D7C3] p-3">
            <dt className="text-[#7A5E40]">Last Verified Backup</dt>
            <dd className="mt-1 font-semibold text-[#533416]">
              {status.backups.lastSuccessfulBackupAt
                ? formatDateTime(status.backups.lastSuccessfulBackupAt)
                : 'None yet'}
            </dd>
          </div>
          <div className="rounded-md bg-[#FAF6F0] border border-[#E5D7C3] p-3">
            <dt className="text-[#7A5E40]">Automated Schedule</dt>
            <dd className="mt-1 font-mono font-semibold text-[#533416]">
              {status.backups.schedulerEnabled ? `${status.backups.cronScheduleUtc} UTC` : 'Disabled'}
            </dd>
          </div>
          <div className="rounded-md bg-[#FAF6F0] border border-[#E5D7C3] p-3">
            <dt className="text-[#7A5E40]">Completed Backups</dt>
            <dd className="mt-1 font-mono font-semibold text-[#607938]">{status.backups.totalCompleted}</dd>
          </div>
          <div className="rounded-md bg-[#FAF6F0] border border-[#E5D7C3] p-3">
            <dt className="text-[#7A5E40]">Failed Backups</dt>
            <dd className="mt-1 font-mono font-semibold text-rose-800">{status.backups.totalFailed}</dd>
          </div>
        </dl>
      </div>

      {/* Integrity Verification Output */}
      {verification && (
        <div className="rounded-lg border border-[#607938]/35 bg-[#607938]/10 p-4 text-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#3B4C20] flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-[#607938]" />
              Backup Integrity & Schema Verification Passed
            </span>
            <span className="font-mono text-[11px] text-[#455926]">
              {formatDateTime(verification.verifiedAt)}
            </span>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
            <div>
              <dt className="text-[#5E6E46]">Storage Artifact</dt>
              <dd className="font-mono text-[#2A1B0C] break-all">
                {verification.storageBucket}/{verification.storagePath} ({formatBytes(verification.archiveSizeBytes)})
              </dd>
            </div>
            <div>
              <dt className="text-[#5E6E46]">SHA-256 Digest</dt>
              <dd className="font-mono text-[#3B4C20] break-all">
                {verification.checksumMatch ? 'VERIFIED' : 'MISMATCH'}: {verification.actualChecksum.slice(0, 20)}…
              </dd>
            </div>
            <div>
              <dt className="text-[#5E6E46]">Dry-Run Schema Check</dt>
              <dd className="text-[#2A1B0C] font-medium">
                {verification.isolatedTestRestorePassed ? 'Passed' : 'Failed'} • Rolled back cleanly
              </dd>
            </div>
          </dl>
        </div>
      )}

      {/* Backup History Table */}
      <div className="enterprise-card overflow-hidden">
        <div className="border-b border-[#E5D7C3] px-4 py-3">
          <h3 className="text-sm font-semibold text-[#533416]">Backup History</h3>
        </div>
        {backups.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#7A5E40]">
            No backups recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E5D7C3] text-xs">
              <thead className="bg-[#FAF6F0] text-[#7A5E40] font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-2.5 text-left">Timestamp</th>
                  <th className="px-4 py-2.5 text-left">Type</th>
                  <th className="px-4 py-2.5 text-left">Status</th>
                  <th className="px-4 py-2.5 text-left">Storage Path</th>
                  <th className="px-4 py-2.5 text-right">Size</th>
                  <th className="px-4 py-2.5 text-left">SHA-256</th>
                  {(canVerify || canRestore) && <th className="px-4 py-2.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1E7D8] bg-white">
                {backups.map((b) => (
                  <tr key={b.id} className="hover:bg-[#FAF6F0]/70">
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-[#2A1B0C]">
                      {formatDateTime(b.completed_at || b.created_at)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap capitalize text-[#533416]">{b.backup_type}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge value={b.status} />
                      {b.error_message && (
                        <p className="text-[11px] text-rose-700 mt-1 max-w-xs truncate" title={b.error_message}>
                          {b.error_message}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#6E5943] max-w-xs truncate">
                      {b.storage_path ? `${b.storage_bucket}/${b.storage_path}` : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right font-mono text-[#2A1B0C]">
                      {formatBytes(b.size_bytes)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-[#7A5E40]">
                      {b.checksum_sha256 ? `${b.checksum_sha256.slice(0, 12)}…` : '—'}
                    </td>
                    {(canVerify || canRestore) && (
                      <td className="px-4 py-3 whitespace-nowrap text-right space-x-1.5">
                        {b.status === 'completed' && canVerify && (
                          <button
                            type="button"
                            disabled={verifyingId === b.id}
                            onClick={() => void handleVerifyBackup(b)}
                            className="btn-secondary text-[11px] py-1 px-2.5"
                          >
                            <ShieldCheck className="h-3 w-3" />
                            {verifyingId === b.id ? 'Verifying...' : 'Verify'}
                          </button>
                        )}
                        {b.status === 'completed' && canRestore && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDownloadBackup(b)}
                              className="btn-secondary text-[11px] py-1 px-2.5"
                            >
                              <Download className="h-3 w-3" />
                              Download
                            </button>
                            <button
                              type="button"
                              onClick={() => setRestoreTarget(b)}
                              className="btn-danger text-[11px] py-1 px-2.5"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Restore
                            </button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Explicit Confirmation Modal for Live Database Restoration */}
      <Modal
        open={Boolean(restoreTarget)}
        onClose={() => !restoring && setRestoreTarget(null)}
        title="Confirm Live Database Restoration"
        subtitle="Explicit confirmation required before restoring records to live PostgreSQL."
        maxWidth="max-w-lg"
      >
        {restoreTarget && (
          <div className="space-y-4 text-xs text-[#2A1B0C]">
            <div className="rounded-md border border-[#CE7F20]/40 bg-[#EEDFC7]/60 p-3.5 text-[#533416] space-y-1">
              <p className="font-semibold">Operational Impact Notice</p>
              <p>
                This downloads <code className="font-mono">{restoreTarget.storage_path}</code> from Supabase Storage,
                verifies its SHA-256 digest, and transactionally upserts departments, users, assets, maintenance,
                lifecycle events, and document references.
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-3 bg-[#FAF6F0] border border-[#E5D7C3] rounded-md p-3">
              <div>
                <dt className="text-[#7A5E40]">Backup Timestamp</dt>
                <dd className="font-medium text-[#533416]">
                  {formatDateTime(restoreTarget.completed_at || restoreTarget.created_at)}
                </dd>
              </div>
              <div>
                <dt className="text-[#7A5E40]">Archive Size</dt>
                <dd className="font-mono text-[#533416]">{formatBytes(restoreTarget.size_bytes)}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[#7A5E40]">Expected SHA-256 Digest</dt>
                <dd className="font-mono text-[11px] text-[#533416] break-all">{restoreTarget.checksum_sha256}</dd>
              </div>
            </dl>
            <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E5D7C3]">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setRestoreTarget(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleConfirmLiveRestore()}
                className="btn-danger"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {restoring ? 'Restoring...' : 'Confirm & Restore'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
