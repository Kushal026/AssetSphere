# AssetSphere — Cloud Backup & Disaster Recovery Runbook

## 1. Backup Architecture
AssetSphere isolates operational relational data from backup artifacts across two managed cloud services:
- **Primary Database**: Supabase Managed PostgreSQL (`departments`, `users`, `assets`, `asset_lifecycle_events`, `maintenance_records`, `asset_documents`, `activity_logs`, `backup_records`).
- **Off-Database Backup Vault**: Private Supabase Object Storage bucket (`asset-backups`).

### How Automated & Manual Backups Execute
1. Triggered daily at `02:00 UTC` via `node-cron` (`BACKUP_CRON_SCHEDULE`) or on-demand by an **Administrator** (`POST /api/v1/backups/trigger`).
2. The backend opens a `REPEATABLE READ READ ONLY` PostgreSQL transaction to guarantee cross-table referential consistency.
3. All domain tables are serialized to JSON, compressed with `gzip`, and hashed with **SHA-256**.
4. The compressed archive is uploaded to `asset-backups/backups/YYYY-MM-DD/assetsphere-backup-<uuid>.json.gz`.
5. Only after object storage confirms upload does PostgreSQL record `status = 'completed'`, byte size, row counts, and SHA-256 checksum in `backup_records`. Any failure records `status = 'failed'` with the exact error message.

---

## 2. Recovery Procedure A — Application-Level Restoration (Accidental Deletion / Data Corruption)
Use this procedure when operational records (assets, maintenance schedules, departments, or user mappings) are accidentally deleted or modified while PostgreSQL remains reachable:

1. Sign in as an **Administrator** and open **Cloud Infrastructure → Cloud Backup & Disaster Recovery History**.
2. Identify the latest `completed` backup timestamp prior to the incident.
3. Click **Restore** (or call `POST /api/v1/backups/:id/restore`).
4. The backend:
   - Downloads the `.json.gz` artifact from Supabase Object Storage (`asset-backups`).
   - Computes the live SHA-256 digest and rejects restoration (`422`) if it does not match `backup_records.checksum_sha256`.
   - Opens a PostgreSQL transaction (`BEGIN ... COMMIT`) and upserts tables in foreign-key dependency order: `departments` → `users` → `assets` → `asset_lifecycle_events` → `maintenance_records` → `asset_documents`.
   - Logs a `backup.restored` audit entry in `activity_logs`.

---

## 3. Recovery Procedure B — Full Database Rebuild (Catastrophic Instance Failure)
Use this procedure if the primary PostgreSQL database is destroyed or migrated to a new cloud project:

1. Provision a new Supabase PostgreSQL database and apply the schema:
   ```bash
   psql "$NEW_DATABASE_URL" -f database/migrations/001_initial_schema.sql
   ```
2. Download the desired `.json.gz` backup artifact from the Supabase Dashboard (**Storage → `asset-backups`**) or via CLI.
3. Verify its integrity locally:
   ```bash
   sha256sum assetsphere-backup-<id>.json.gz
   gunzip assetsphere-backup-<id>.json.gz
   ```
4. Update `DATABASE_URL` in Render environment variables and redeploy the stateless backend.
5. Re-run `POST /api/v1/backups/:id/restore` or import the verified JSON tables in dependency order (`departments` first, then `users`, `assets`, etc.).

---

## 4. Documented `pg_dump` / `psql` Native Backup Alternative
For organizations with direct PostgreSQL client access:
```bash
# Create compressed custom-format dump
pg_dump "$DATABASE_URL" -Fc --no-owner --no-acl -f assetsphere_$(date +%F).dump

# Restore into target PostgreSQL instance
pg_restore --dbname="$NEW_DATABASE_URL" --clean --if-exists --no-owner assetsphere_YYYY-MM-DD.dump
```
