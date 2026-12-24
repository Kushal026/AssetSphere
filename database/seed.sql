-- Optional reference seed data for departments
-- Run after 001_initial_schema.sql in Supabase SQL Editor or psql

INSERT INTO departments (name, code, cost_center, description)
VALUES
  ('Cloud Engineering', 'ENG-CLD', 'CC-1001', 'Core platform, SRE, and cloud infrastructure teams'),
  ('Information Technology', 'IT-OPS', 'CC-1002', 'Corporate endpoints, networking, and security operations'),
  ('Data & Analytics', 'DATA-AI', 'CC-1003', 'Compute clusters, workstations, and BI infrastructure'),
  ('Finance & Operations', 'FIN-OPS', 'CC-1004', 'Enterprise procurement, compliance, and office hardware'),
  ('Facilities & Manufacturing', 'FAC-MFG', 'CC-1005', 'Industrial machinery, UPS units, and physical plant gear')
ON CONFLICT (code) DO NOTHING;
