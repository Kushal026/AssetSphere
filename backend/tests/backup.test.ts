import { describe, expect, it } from 'vitest';
import {
  BackupSnapshotPayload,
  serializeAndHashBackup,
  verifyAndParseBackup,
} from '../src/services/backupService';

describe('Cloud Backup Integrity & Serialization', () => {
  const samplePayload: BackupSnapshotPayload = {
    schemaVersion: 1,
    application: 'AssetSphere',
    createdAt: '2026-12-01T00:00:00.000Z',
    backupId: '11111111-1111-1111-1111-111111111111',
    rowCounts: {
      departments: 1,
      users: 1,
      assets: 1,
      asset_lifecycle_events: 1,
      maintenance_records: 0,
      asset_documents: 0,
      activity_logs: 1,
    },
    tables: {
      departments: [{ id: 'dept-1', name: 'Cloud Engineering', code: 'ENG-CLD' }],
      users: [{ id: 'user-1', email: 'admin@assetsphere.io', role: 'administrator' }],
      assets: [{ id: 'asset-1', asset_tag: 'AS-001', name: 'Production Server' }],
      asset_lifecycle_events: [{ id: 'ev-1', event_type: 'registered' }],
      maintenance_records: [],
      asset_documents: [],
      activity_logs: [{ id: 'log-1', action: 'asset.created' }],
    },
  };

  it('compresses, computes SHA-256 checksum, and verifies intact archives', () => {
    const { compressed, checksumSha256 } = serializeAndHashBackup(samplePayload);
    expect(checksumSha256).toMatch(/^[a-f0-9]{64}$/);

    const parsed = verifyAndParseBackup(compressed, checksumSha256);
    expect(parsed.backupId).toBe(samplePayload.backupId);
    expect(parsed.tables.assets[0].asset_tag).toBe('AS-001');
  });

  it('rejects tampered or corrupted backup archives via SHA-256 verification', () => {
    const { compressed, checksumSha256 } = serializeAndHashBackup(samplePayload);
    const corrupted = Buffer.from(compressed);
    corrupted[corrupted.length - 1] ^= 0xff;

    expect(() => verifyAndParseBackup(corrupted, checksumSha256)).toThrow(
      /checksum mismatch/i
    );
  });
});
