-- AssetSphere Migration 002: Demo Data Isolation Flag
-- Allows repeatable TechNova Solutions demo datasets to coexist safely
-- alongside real organizational records and be cleanly removed.

ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE asset_lifecycle_events ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE maintenance_records ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE asset_documents ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_departments_is_demo ON departments(is_demo) WHERE is_demo = TRUE;
CREATE INDEX IF NOT EXISTS idx_users_is_demo ON users(is_demo) WHERE is_demo = TRUE;
CREATE INDEX IF NOT EXISTS idx_assets_is_demo ON assets(is_demo) WHERE is_demo = TRUE;
CREATE INDEX IF NOT EXISTS idx_maintenance_is_demo ON maintenance_records(is_demo) WHERE is_demo = TRUE;
CREATE INDEX IF NOT EXISTS idx_documents_is_demo ON asset_documents(is_demo) WHERE is_demo = TRUE;
CREATE INDEX IF NOT EXISTS idx_activity_logs_is_demo ON activity_logs(is_demo) WHERE is_demo = TRUE;
