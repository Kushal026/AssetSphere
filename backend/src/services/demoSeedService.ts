import { getDbPool, query, withTransaction } from '../config/db';
import { env } from '../config/env';
import { getSupabaseAdmin } from '../config/supabase';
import { AppError } from '../middleware/errorHandler';
import { logActivity } from './activityLogger';
import { deleteObjectFromStorage, uploadBufferToStorage } from './storageService';

export interface DemoStatusSummary {
  hasDemoData: boolean;
  counts: {
    departments: number;
    users: number;
    assets: number;
    lifecycleEvents: number;
    maintenanceRecords: number;
    documents: number;
    activityLogs: number;
  };
  realCounts: {
    departments: number;
    users: number;
    assets: number;
  };
}

/**
 * Ensures the is_demo isolation column exists on all target tables.
 * Safe and idempotent to run before checking or seeding demo data.
 */
export async function ensureDemoSchema(): Promise<void> {
  const tables = [
    'departments',
    'users',
    'assets',
    'asset_lifecycle_events',
    'maintenance_records',
    'asset_documents',
    'activity_logs',
  ];
  for (const table of tables) {
    await query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE`);
  }
}

export async function getDemoStatus(): Promise<DemoStatusSummary> {
  await ensureDemoSchema();

  const [depts, users, assets, events, maint, docs, logs] = await Promise.all([
    query<{ demo: number; real: number }>(
      `SELECT COUNT(*) FILTER (WHERE is_demo)::int AS demo, COUNT(*) FILTER (WHERE NOT is_demo)::int AS real FROM departments`
    ),
    query<{ demo: number; real: number }>(
      `SELECT COUNT(*) FILTER (WHERE is_demo)::int AS demo, COUNT(*) FILTER (WHERE NOT is_demo)::int AS real FROM users`
    ),
    query<{ demo: number; real: number }>(
      `SELECT COUNT(*) FILTER (WHERE is_demo)::int AS demo, COUNT(*) FILTER (WHERE NOT is_demo)::int AS real FROM assets`
    ),
    query<{ demo: number }>(`SELECT COUNT(*) FILTER (WHERE is_demo)::int AS demo FROM asset_lifecycle_events`),
    query<{ demo: number }>(`SELECT COUNT(*) FILTER (WHERE is_demo)::int AS demo FROM maintenance_records`),
    query<{ demo: number }>(`SELECT COUNT(*) FILTER (WHERE is_demo)::int AS demo FROM asset_documents`),
    query<{ demo: number }>(`SELECT COUNT(*) FILTER (WHERE is_demo)::int AS demo FROM activity_logs`),
  ]);

  const counts = {
    departments: depts.rows[0]?.demo ?? 0,
    users: users.rows[0]?.demo ?? 0,
    assets: assets.rows[0]?.demo ?? 0,
    lifecycleEvents: events.rows[0]?.demo ?? 0,
    maintenanceRecords: maint.rows[0]?.demo ?? 0,
    documents: docs.rows[0]?.demo ?? 0,
    activityLogs: logs.rows[0]?.demo ?? 0,
  };

  return {
    hasDemoData: Object.values(counts).some((c) => c > 0),
    counts,
    realCounts: {
      departments: depts.rows[0]?.real ?? 0,
      users: users.rows[0]?.real ?? 0,
      assets: assets.rows[0]?.real ?? 0,
    },
  };
}

function isoDateDaysOffset(daysOffset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

function isoTimestampDaysOffset(daysOffset: number, hourUtc = 10): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysOffset);
  d.setUTCHours(hourUtc, 15, 0, 0);
  return d.toISOString();
}

/**
 * Builds a valid single-page PDF document buffer in memory for realistic Supabase Storage demos.
 */
function buildSamplePdfBuffer(title: string, lines: string[]): Buffer {
  const escapePdf = (text: string) =>
    text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const textOps = [
    'BT',
    '/F1 15 Tf',
    '50 760 Td',
    `(${escapePdf(title)}) Tj`,
    '/F1 10 Tf',
    '0 -24 Td',
    '(TechNova Solutions - AssetSphere Cloud Enterprise Archive) Tj',
    '0 -18 Td',
  ];

  for (const line of lines) {
    textOps.push(`(${escapePdf(line)}) Tj`);
    textOps.push('0 -16 Td');
  }
  textOps.push('ET');
  const streamContent = textOps.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}

const DEMO_DEPARTMENTS = [
  {
    id: 'd1000000-0000-4000-8000-000000000001',
    name: 'IT Department',
    code: 'TN-IT',
    cost_center: 'CC-201',
    description: 'Enterprise IT infrastructure, endpoint provisioning, network security, and cloud operations',
  },
  {
    id: 'd1000000-0000-4000-8000-000000000002',
    name: 'Engineering',
    code: 'TN-ENG',
    cost_center: 'CC-202',
    description: 'Platform software engineering, DevOps, QA automation, and build compute clusters',
  },
  {
    id: 'd1000000-0000-4000-8000-000000000003',
    name: 'Human Resources',
    code: 'TN-HR',
    cost_center: 'CC-203',
    description: 'Talent acquisition, employee onboarding hardware, and workplace experience',
  },
  {
    id: 'd1000000-0000-4000-8000-000000000004',
    name: 'Finance',
    code: 'TN-FIN',
    cost_center: 'CC-204',
    description: 'Corporate accounting, procurement compliance, audit, and financial planning',
  },
  {
    id: 'd1000000-0000-4000-8000-000000000005',
    name: 'Operations',
    code: 'TN-OPS',
    cost_center: 'CC-205',
    description: 'Facilities management, conference rooms, physical security, and logistics systems',
  },
];

const DEMO_USERS = [
  // 1 Administrator
  {
    id: 'a1000000-0000-4000-8000-000000000001',
    email: 'priya.nair@technova-demo.local',
    full_name: 'Priya Nair',
    role: 'administrator',
    deptIdx: 0,
    job_title: 'VP of Information Technology',
  },
  // 3 Asset Managers
  {
    id: 'a1000000-0000-4000-8000-000000000002',
    email: 'marcus.vance@technova-demo.local',
    full_name: 'Marcus Vance',
    role: 'asset_manager',
    deptIdx: 0,
    job_title: 'Lead IT Asset Manager',
  },
  {
    id: 'a1000000-0000-4000-8000-000000000003',
    email: 'elena.rostova@technova-demo.local',
    full_name: 'Elena Rostova',
    role: 'asset_manager',
    deptIdx: 1,
    job_title: 'Infrastructure & Lab Manager',
  },
  {
    id: 'a1000000-0000-4000-8000-000000000004',
    email: 'david.kim@technova-demo.local',
    full_name: 'David Kim',
    role: 'asset_manager',
    deptIdx: 4,
    job_title: 'Facilities & Operations Manager',
  },
  // 14 Employees distributed across all 5 departments
  { id: 'a1000000-0000-4000-8000-000000000005', email: 'arjun.mehta@technova-demo.local', full_name: 'Arjun Mehta', role: 'employee', deptIdx: 0, job_title: 'Network Security Analyst' },
  { id: 'a1000000-0000-4000-8000-000000000006', email: 'claire.bennett@technova-demo.local', full_name: 'Claire Bennett', role: 'employee', deptIdx: 0, job_title: 'Systems Administrator' },
  { id: 'a1000000-0000-4000-8000-000000000007', email: 'lucas.silva@technova-demo.local', full_name: 'Lucas Silva', role: 'employee', deptIdx: 1, job_title: 'Senior Cloud Engineer' },
  { id: 'a1000000-0000-4000-8000-000000000008', email: 'hannah.cho@technova-demo.local', full_name: 'Hannah Cho', role: 'employee', deptIdx: 1, job_title: 'Backend Architect' },
  { id: 'a1000000-0000-4000-8000-000000000009', email: 'omar.farooq@technova-demo.local', full_name: 'Omar Farooq', role: 'employee', deptIdx: 1, job_title: 'Site Reliability Engineer' },
  { id: 'a1000000-0000-4000-8000-000000000010', email: 'sophie.martin@technova-demo.local', full_name: 'Sophie Martin', role: 'employee', deptIdx: 1, job_title: 'QA Automation Lead' },
  { id: 'a1000000-0000-4000-8000-000000000011', email: 'ryan.patel@technova-demo.local', full_name: 'Ryan Patel', role: 'employee', deptIdx: 1, job_title: 'Frontend Engineer' },
  { id: 'a1000000-0000-4000-8000-000000000012', email: 'maya.lin@technova-demo.local', full_name: 'Maya Lin', role: 'employee', deptIdx: 2, job_title: 'HR Business Partner' },
  { id: 'a1000000-0000-4000-8000-000000000013', email: 'noah.brooks@technova-demo.local', full_name: 'Noah Brooks', role: 'employee', deptIdx: 2, job_title: 'Technical Recruiter' },
  { id: 'a1000000-0000-4000-8000-000000000014', email: 'isabella.cruz@technova-demo.local', full_name: 'Isabella Cruz', role: 'employee', deptIdx: 3, job_title: 'Senior Financial Analyst' },
  { id: 'a1000000-0000-4000-8000-000000000015', email: 'ethan.wright@technova-demo.local', full_name: 'Ethan Wright', role: 'employee', deptIdx: 3, job_title: 'Procurement Specialist' },
  { id: 'a1000000-0000-4000-8000-000000000016', email: 'zoe.adams@technova-demo.local', full_name: 'Zoe Adams', role: 'employee', deptIdx: 3, job_title: 'Corporate Controller' },
  { id: 'a1000000-0000-4000-8000-000000000017', email: 'liam.oconnor@technova-demo.local', full_name: 'Liam OConnor', role: 'employee', deptIdx: 4, job_title: 'Workplace Coordinator' },
  { id: 'a1000000-0000-4000-8000-000000000018', email: 'amara.okafor@technova-demo.local', full_name: 'Amara Okafor', role: 'employee', deptIdx: 4, job_title: 'Logistics Analyst' },
] as const;

interface DemoAssetSeed {
  tag: string;
  name: string;
  category: string;
  manufacturer: string;
  model: string;
  serial: string;
  purchaseDaysAgo: number;
  cost: number;
  residual: number;
  lifeYears: number;
  warrantyDaysFromPurchase: number;
  vendor: string;
  status: 'active' | 'in_maintenance' | 'retired' | 'archived';
  location: string;
  deptIdx: number;
  userIdx: number | null;
  transferredFromDeptIdx?: number;
}

const DEMO_ASSETS: DemoAssetSeed[] = [
  // Laptops (16: HP, Dell, Lenovo)
  { tag: 'TN-LAP-101', name: 'Engineering Workstation Laptop #1', category: 'Laptop', manufacturer: 'Dell', model: 'XPS 15 9530', serial: 'DLXPS-9530-0101', purchaseDaysAgo: 420, cost: 2450, residual: 350, lifeYears: 4, warrantyDaysFromPurchase: 1095, vendor: 'CDW Enterprise', status: 'active', location: 'HQ Floor 3 - Eng', deptIdx: 1, userIdx: 6, transferredFromDeptIdx: 0 },
  { tag: 'TN-LAP-102', name: 'Engineering Workstation Laptop #2', category: 'Laptop', manufacturer: 'Lenovo', model: 'ThinkPad X1 Carbon G11', serial: 'LNX1C-1102-0102', purchaseDaysAgo: 510, cost: 2180, residual: 300, lifeYears: 4, warrantyDaysFromPurchase: 1095, vendor: 'Insight Direct', status: 'active', location: 'HQ Floor 3 - Eng', deptIdx: 1, userIdx: 7 },
  { tag: 'TN-LAP-103', name: 'SRE Field Ultrabook', category: 'Laptop', manufacturer: 'Dell', model: 'Latitude 5540', serial: 'DLLAT-5540-0103', purchaseDaysAgo: 680, cost: 1680, residual: 200, lifeYears: 4, warrantyDaysFromPurchase: 730, vendor: 'CDW Enterprise', status: 'active', location: 'Remote / Hybrid', deptIdx: 1, userIdx: 8 },
  { tag: 'TN-LAP-104', name: 'QA Automation Laptop', category: 'Laptop', manufacturer: 'HP', model: 'EliteBook 840 G10', serial: 'HPELB-840G-0104', purchaseDaysAgo: 310, cost: 1750, residual: 250, lifeYears: 4, warrantyDaysFromPurchase: 1095, vendor: 'HP Direct Business', status: 'active', location: 'HQ Floor 3 - QA', deptIdx: 1, userIdx: 9 },
  { tag: 'TN-LAP-105', name: 'Frontend Dev Laptop', category: 'Laptop', manufacturer: 'Lenovo', model: 'ThinkPad T14 Gen 4', serial: 'LNT14-4005-0105', purchaseDaysAgo: 210, cost: 1620, residual: 200, lifeYears: 4, warrantyDaysFromPurchase: 1095, vendor: 'Insight Direct', status: 'active', location: 'HQ Floor 3 - Eng', deptIdx: 1, userIdx: 10 },
  { tag: 'TN-LAP-106', name: 'IT Security Analyst Laptop', category: 'Laptop', manufacturer: 'Lenovo', model: 'ThinkPad X1 Carbon G11', serial: 'LNX1C-1106-0106', purchaseDaysAgo: 760, cost: 2290, residual: 300, lifeYears: 4, warrantyDaysFromPurchase: 800, vendor: 'Insight Direct', status: 'active', location: 'HQ Floor 2 - SOC', deptIdx: 0, userIdx: 4 },
  { tag: 'TN-LAP-107', name: 'SysAdmin Mobile Terminal', category: 'Laptop', manufacturer: 'HP', model: 'EliteBook 860 G10', serial: 'HPELB-860G-0107', purchaseDaysAgo: 480, cost: 1890, residual: 250, lifeYears: 4, warrantyDaysFromPurchase: 1095, vendor: 'HP Direct Business', status: 'in_maintenance', location: 'IT Repair Bench', deptIdx: 0, userIdx: 5 },
  { tag: 'TN-LAP-108', name: 'HR Onboarding Laptop #1', category: 'Laptop', manufacturer: 'Dell', model: 'Latitude 5440', serial: 'DLLAT-5440-0108', purchaseDaysAgo: 620, cost: 1420, residual: 180, lifeYears: 4, warrantyDaysFromPurchase: 660, vendor: 'Dell Business', status: 'active', location: 'HQ Floor 1 - HR', deptIdx: 2, userIdx: 11, transferredFromDeptIdx: 0 },
  { tag: 'TN-LAP-109', name: 'Talent Acquisition Laptop', category: 'Laptop', manufacturer: 'HP', model: 'ProBook 450 G10', serial: 'HPPBK-450G-0109', purchaseDaysAgo: 290, cost: 1240, residual: 150, lifeYears: 4, warrantyDaysFromPurchase: 730, vendor: 'HP Direct Business', status: 'active', location: 'HQ Floor 1 - HR', deptIdx: 2, userIdx: 12 },
  { tag: 'TN-LAP-110', name: 'Financial Modeling Laptop', category: 'Laptop', manufacturer: 'Dell', model: 'Latitude 7440', serial: 'DLLAT-7440-0110', purchaseDaysAgo: 390, cost: 1940, residual: 250, lifeYears: 4, warrantyDaysFromPurchase: 1095, vendor: 'Dell Business', status: 'active', location: 'HQ Floor 4 - Finance', deptIdx: 3, userIdx: 13 },
  { tag: 'TN-LAP-111', name: 'Procurement Lead Laptop', category: 'Laptop', manufacturer: 'Lenovo', model: 'ThinkPad T14s Gen 4', serial: 'LNT14S-411-0111', purchaseDaysAgo: 880, cost: 1580, residual: 200, lifeYears: 4, warrantyDaysFromPurchase: 915, vendor: 'CDW Enterprise', status: 'active', location: 'HQ Floor 4 - Finance', deptIdx: 3, userIdx: 14 },
  { tag: 'TN-LAP-112', name: 'Controller Audit Laptop', category: 'Laptop', manufacturer: 'HP', model: 'EliteBook 840 G9', serial: 'HPELB-8409-0112', purchaseDaysAgo: 1050, cost: 1690, residual: 200, lifeYears: 4, warrantyDaysFromPurchase: 1095, vendor: 'HP Direct Business', status: 'active', location: 'HQ Floor 4 - Finance', deptIdx: 3, userIdx: 15 },
  { tag: 'TN-LAP-113', name: 'Operations Field Tablet/Laptop', category: 'Laptop', manufacturer: 'Dell', model: 'Latitude 5430 Rugged', serial: 'DLLAT-R543-0113', purchaseDaysAgo: 540, cost: 2350, residual: 300, lifeYears: 5, warrantyDaysFromPurchase: 1095, vendor: 'Dell Business', status: 'active', location: 'Warehouse Wing B', deptIdx: 4, userIdx: 16 },
  { tag: 'TN-LAP-114', name: 'Logistics Dispatch Laptop', category: 'Laptop', manufacturer: 'Lenovo', model: 'ThinkPad L15 Gen 4', serial: 'LNL15-4014-0114', purchaseDaysAgo: 180, cost: 1320, residual: 150, lifeYears: 4, warrantyDaysFromPurchase: 1095, vendor: 'Insight Direct', status: 'active', location: 'Warehouse Wing A', deptIdx: 4, userIdx: 17 },
  { tag: 'TN-LAP-115', name: 'Legacy Eng Laptop (2021)', category: 'Laptop', manufacturer: 'Dell', model: 'Latitude 5510', serial: 'DLLAT-5510-0115', purchaseDaysAgo: 1750, cost: 1550, residual: 150, lifeYears: 4, warrantyDaysFromPurchase: 1095, vendor: 'Dell Business', status: 'retired', location: 'IT Decommission Cage', deptIdx: 0, userIdx: null },
  { tag: 'TN-LAP-116', name: 'Legacy HR Laptop (2020)', category: 'Laptop', manufacturer: 'HP', model: 'ProBook 440 G7', serial: 'HPPBK-4407-0116', purchaseDaysAgo: 2050, cost: 1180, residual: 100, lifeYears: 4, warrantyDaysFromPurchase: 730, vendor: 'CDW Enterprise', status: 'archived', location: 'Recycled Archive', deptIdx: 2, userIdx: null },

  // Desktops (6)
  { tag: 'TN-DSK-201', name: 'Compile & Build Desktop #1', category: 'Desktop', manufacturer: 'Dell', model: 'Precision 3660 Tower', serial: 'DLPRC-3660-0201', purchaseDaysAgo: 610, cost: 2890, residual: 350, lifeYears: 5, warrantyDaysFromPurchase: 1095, vendor: 'Dell Business', status: 'active', location: 'HQ Floor 3 - Lab', deptIdx: 1, userIdx: 2 },
  { tag: 'TN-DSK-202', name: 'Finance ERP Workstation', category: 'Desktop', manufacturer: 'HP', model: 'EliteDesk 800 G9', serial: 'HPELD-8009-0202', purchaseDaysAgo: 440, cost: 1480, residual: 180, lifeYears: 5, warrantyDaysFromPurchase: 1095, vendor: 'HP Direct Business', status: 'active', location: 'HQ Floor 4 - Finance', deptIdx: 3, userIdx: 13 },
  { tag: 'TN-DSK-203', name: 'IT Helpdesk Kiosk Desktop', category: 'Desktop', manufacturer: 'Lenovo', model: 'ThinkCentre M90q Gen 4', serial: 'LNM90Q-403-0203', purchaseDaysAgo: 295, cost: 1190, residual: 150, lifeYears: 5, warrantyDaysFromPurchase: 1095, vendor: 'Insight Direct', status: 'active', location: 'HQ Floor 2 - Helpdesk', deptIdx: 0, userIdx: 1 },
  { tag: 'TN-DSK-204', name: 'HR Front Desk Terminal', category: 'Desktop', manufacturer: 'Dell', model: 'OptiPlex 7010 Micro', serial: 'DLOPT-7010-0204', purchaseDaysAgo: 810, cost: 1080, residual: 120, lifeYears: 5, warrantyDaysFromPurchase: 840, vendor: 'Dell Business', status: 'active', location: 'HQ Floor 1 - Reception', deptIdx: 2, userIdx: 11 },
  { tag: 'TN-DSK-205', name: 'Warehouse Receiving Terminal', category: 'Desktop', manufacturer: 'HP', model: 'ProDesk 600 G6', serial: 'HPPDK-6006-0205', purchaseDaysAgo: 1520, cost: 1120, residual: 100, lifeYears: 5, warrantyDaysFromPurchase: 1095, vendor: 'CDW Enterprise', status: 'in_maintenance', location: 'Warehouse Dock 1', deptIdx: 4, userIdx: 17 },
  { tag: 'TN-DSK-206', name: 'Retired Reception Desktop', category: 'Desktop', manufacturer: 'Dell', model: 'OptiPlex 5070', serial: 'DLOPT-5070-0206', purchaseDaysAgo: 1980, cost: 980, residual: 80, lifeYears: 5, warrantyDaysFromPurchase: 1095, vendor: 'Dell Business', status: 'retired', location: 'IT Storage Vault', deptIdx: 4, userIdx: null },

  // Servers (5)
  { tag: 'TN-SRV-301', name: 'Primary App Virtualization Host', category: 'Server', manufacturer: 'Dell', model: 'PowerEdge R760', serial: 'DLPWR-R760-0301', purchaseDaysAgo: 380, cost: 11400, residual: 1500, lifeYears: 6, warrantyDaysFromPurchase: 1825, vendor: 'Dell Enterprise', status: 'active', location: 'Server Room Rack A1', deptIdx: 0, userIdx: 0 },
  { tag: 'TN-SRV-302', name: 'CI/CD Build Runner Cluster Node', category: 'Server', manufacturer: 'HPE', model: 'ProLiant DL380 Gen11', serial: 'HPEDL-380G-0302', purchaseDaysAgo: 460, cost: 9850, residual: 1200, lifeYears: 6, warrantyDaysFromPurchase: 1825, vendor: 'Insight Direct', status: 'active', location: 'Server Room Rack A2', deptIdx: 1, userIdx: 2 },
  { tag: 'TN-SRV-303', name: 'Internal Backup & Staging Host', category: 'Server', manufacturer: 'Lenovo', model: 'ThinkSystem SR650 V3', serial: 'LNSR650-V3-0303', purchaseDaysAgo: 730, cost: 8600, residual: 1000, lifeYears: 6, warrantyDaysFromPurchase: 1095, vendor: 'CDW Enterprise', status: 'in_maintenance', location: 'Server Room Rack B1', deptIdx: 0, userIdx: 1 },
  { tag: 'TN-SRV-304', name: 'QA Staging Database Node', category: 'Server', manufacturer: 'Dell', model: 'PowerEdge R650xs', serial: 'DLPWR-R650-0304', purchaseDaysAgo: 1120, cost: 7400, residual: 800, lifeYears: 5, warrantyDaysFromPurchase: 1145, vendor: 'Dell Enterprise', status: 'active', location: 'Server Room Rack B2', deptIdx: 1, userIdx: 8 },
  { tag: 'TN-SRV-305', name: 'Legacy File Server (2020)', category: 'Server', manufacturer: 'HPE', model: 'ProLiant DL360 Gen10', serial: 'HPEDL-360G-0305', purchaseDaysAgo: 2100, cost: 6900, residual: 600, lifeYears: 5, warrantyDaysFromPurchase: 1095, vendor: 'CDW Enterprise', status: 'retired', location: 'Decommissioned Rack', deptIdx: 0, userIdx: null },

  // Networking (5)
  { tag: 'TN-NET-401', name: 'Core Campus Distribution Switch', category: 'Networking', manufacturer: 'Cisco', model: 'Catalyst 9300-48P', serial: 'CSC9300-48-0401', purchaseDaysAgo: 590, cost: 6400, residual: 800, lifeYears: 7, warrantyDaysFromPurchase: 1825, vendor: 'CDW Networking', status: 'active', location: 'MDF Core Closet', deptIdx: 0, userIdx: 4 },
  { tag: 'TN-NET-402', name: 'Edge Perimeter Security Firewall', category: 'Networking', manufacturer: 'Cisco', model: 'Meraki MX85', serial: 'CSMX85-002-0402', purchaseDaysAgo: 410, cost: 3450, residual: 400, lifeYears: 5, warrantyDaysFromPurchase: 1825, vendor: 'CDW Networking', status: 'active', location: 'MDF Core Closet', deptIdx: 0, userIdx: 4 },
  { tag: 'TN-NET-403', name: 'Engineering Lab L3 Switch', category: 'Networking', manufacturer: 'Aruba', model: 'CX 6300M 24G', serial: 'ARU6300-24-0403', purchaseDaysAgo: 320, cost: 4100, residual: 500, lifeYears: 6, warrantyDaysFromPurchase: 1825, vendor: 'Insight Direct', status: 'active', location: 'HQ Floor 3 Lab IDF', deptIdx: 1, userIdx: 2, transferredFromDeptIdx: 0 },
  { tag: 'TN-NET-404', name: 'Warehouse Mesh Gateway Router', category: 'Networking', manufacturer: 'Ubiquiti', model: 'UniFi Dream Machine Pro', serial: 'UBQUDM-PRO-0404', purchaseDaysAgo: 690, cost: 680, residual: 80, lifeYears: 5, warrantyDaysFromPurchase: 730, vendor: 'Ubiquiti Direct', status: 'in_maintenance', location: 'Warehouse IDF Closet', deptIdx: 4, userIdx: 3 },
  { tag: 'TN-NET-405', name: 'Branch Failover VPN Router', category: 'Networking', manufacturer: 'Cisco', model: 'ISR 4331', serial: 'CSISR43-31-0405', purchaseDaysAgo: 1620, cost: 2950, residual: 300, lifeYears: 5, warrantyDaysFromPurchase: 1095, vendor: 'CDW Networking', status: 'active', location: 'MDF Core Closet', deptIdx: 0, userIdx: 5 },

  // Printers (3)
  { tag: 'TN-PRT-501', name: 'Finance Check & Contract Printer', category: 'Other', manufacturer: 'HP', model: 'LaserJet Enterprise M611dn', serial: 'HPLJM611-0501', purchaseDaysAgo: 640, cost: 1450, residual: 150, lifeYears: 5, warrantyDaysFromPurchase: 675, vendor: 'Staples Business', status: 'active', location: 'HQ Floor 4 - Finance Copy', deptIdx: 3, userIdx: 15 },
  { tag: 'TN-PRT-502', name: 'HR Confidential Multifunction', category: 'Other', manufacturer: 'Brother', model: 'MFC-L8900CDW', serial: 'BRMFC890-0502', purchaseDaysAgo: 490, cost: 820, residual: 80, lifeYears: 5, warrantyDaysFromPurchase: 730, vendor: 'Staples Business', status: 'active', location: 'HQ Floor 1 - HR Suite', deptIdx: 2, userIdx: 12 },
  { tag: 'TN-PRT-503', name: 'Warehouse Label & Manifest Printer', category: 'Other', manufacturer: 'Zebra', model: 'ZT411 Industrial', serial: 'ZBZT411-0503', purchaseDaysAgo: 930, cost: 1850, residual: 200, lifeYears: 5, warrantyDaysFromPurchase: 950, vendor: 'Zebra Partners', status: 'in_maintenance', location: 'Warehouse Packing Bay', deptIdx: 4, userIdx: 17 },

  // Monitors (4)
  { tag: 'TN-MON-601', name: '4K USB-C Hub Monitor #1', category: 'Peripheral', manufacturer: 'Dell', model: 'UltraSharp U2723QE', serial: 'DLU2723-0601', purchaseDaysAgo: 350, cost: 640, residual: 80, lifeYears: 6, warrantyDaysFromPurchase: 1095, vendor: 'Dell Business', status: 'active', location: 'HQ Floor 3 - Eng', deptIdx: 1, userIdx: 6 },
  { tag: 'TN-MON-602', name: '4K USB-C Hub Monitor #2', category: 'Peripheral', manufacturer: 'Dell', model: 'UltraSharp U2723QE', serial: 'DLU2723-0602', purchaseDaysAgo: 350, cost: 640, residual: 80, lifeYears: 6, warrantyDaysFromPurchase: 1095, vendor: 'Dell Business', status: 'active', location: 'HQ Floor 3 - Eng', deptIdx: 1, userIdx: 7 },
  { tag: 'TN-MON-603', name: 'Finance Dual-Screen Display', category: 'Peripheral', manufacturer: 'LG', model: '32UN880-B Ergo 4K', serial: 'LG32UN88-0603', purchaseDaysAgo: 520, cost: 690, residual: 90, lifeYears: 6, warrantyDaysFromPurchase: 1095, vendor: 'CDW Enterprise', status: 'active', location: 'HQ Floor 4 - Finance', deptIdx: 3, userIdx: 14 },
  { tag: 'TN-MON-604', name: 'SOC Telemetry Wall Display', category: 'Peripheral', manufacturer: 'HP', model: 'Z27k G3 4K', serial: 'HPZ27KG3-0604', purchaseDaysAgo: 740, cost: 580, residual: 75, lifeYears: 6, warrantyDaysFromPurchase: 1095, vendor: 'HP Direct Business', status: 'active', location: 'HQ Floor 2 - SOC', deptIdx: 0, userIdx: 4 },

  // Infrastructure (3)
  { tag: 'TN-INF-701', name: 'Server Rack Smart-UPS 3000VA', category: 'Infrastructure', manufacturer: 'APC', model: 'SMT3000RM2UC', serial: 'APCSMT3K-0701', purchaseDaysAgo: 710, cost: 2250, residual: 250, lifeYears: 6, warrantyDaysFromPurchase: 1095, vendor: 'CDW Enterprise', status: 'active', location: 'Server Room Rack A1', deptIdx: 0, userIdx: 1 },
  { tag: 'TN-INF-702', name: 'Boardroom Video Conferencing Bar', category: 'Infrastructure', manufacturer: 'Poly', model: 'Studio X50 + TC8', serial: 'PLYX50TC-0702', purchaseDaysAgo: 430, cost: 3200, residual: 350, lifeYears: 5, warrantyDaysFromPurchase: 730, vendor: 'Insight Direct', status: 'active', location: 'HQ Floor 2 - Boardroom', deptIdx: 4, userIdx: 3, transferredFromDeptIdx: 0 },
  { tag: 'TN-INF-703', name: 'NAS Archive RackStation', category: 'Infrastructure', manufacturer: 'Synology', model: 'RS1221+ 8-Bay', serial: 'SYNRS122-0703', purchaseDaysAgo: 1580, cost: 2650, residual: 300, lifeYears: 5, warrantyDaysFromPurchase: 1095, vendor: 'CDW Enterprise', status: 'retired', location: 'IT Vault Shelf 4', deptIdx: 0, userIdx: null },
];

export async function seedDemoData(triggeredBy?: { id: string; email: string; role: string }): Promise<{
  inserted: DemoStatusSummary['counts'];
  uploadedDocuments: number;
}> {
  const pool = getDbPool();
  if (!pool) {
    throw new AppError('Database connection is not configured.', 503, 'DATABASE_UNCONFIGURED');
  }

  await ensureDemoSchema();
  const current = await getDemoStatus();
  if (current.hasDemoData) {
    throw new AppError(
      'TechNova demo dataset is already loaded. Remove existing demo data first to avoid duplicates.',
      409,
      'DEMO_ALREADY_LOADED'
    );
  }

  // Insert core relational data inside one atomic transaction
  const assetIdsByTag = new Map<string, string>();
  const adminDemoUser = DEMO_USERS[0];
  const managerDemoUser = DEMO_USERS[1];

  await withTransaction(async (client) => {
    // 1. Departments
    for (const dept of DEMO_DEPARTMENTS) {
      await client.query(
        `INSERT INTO departments (id, name, code, cost_center, description, is_demo)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [dept.id, dept.name, dept.code, dept.cost_center, dept.description]
      );
    }

    // 2. Users
    for (const u of DEMO_USERS) {
      await client.query(
        `INSERT INTO users (id, email, full_name, role, department_id, job_title, is_active, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.email, u.full_name, u.role, DEMO_DEPARTMENTS[u.deptIdx].id, u.job_title]
      );
    }

    // 3. Assets & Chronological Lifecycle Events
    for (const a of DEMO_ASSETS) {
      const purchaseDate = isoDateDaysOffset(-a.purchaseDaysAgo);
      const warrantyExpiry = isoDateDaysOffset(-a.purchaseDaysAgo + a.warrantyDaysFromPurchase);
      const deptId = DEMO_DEPARTMENTS[a.deptIdx].id;
      const assignedUserId = a.userIdx !== null ? DEMO_USERS[a.userIdx].id : null;

      const assetRes = await client.query<{ id: string }>(
        `INSERT INTO assets (
          asset_tag, name, category, model, manufacturer, serial_number,
          purchase_date, purchase_cost, vendor_name, warranty_expiry,
          useful_life_years, residual_value, status, location,
          assigned_user_id, department_id, notes, created_by, is_demo
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,TRUE)
        RETURNING id`,
        [
          a.tag,
          a.name,
          a.category,
          a.model,
          a.manufacturer,
          a.serial,
          purchaseDate,
          a.cost,
          a.vendor,
          warrantyExpiry,
          a.lifeYears,
          a.residual,
          a.status,
          a.location,
          assignedUserId,
          deptId,
          `TechNova Solutions corporate asset (${a.category}) procured via ${a.vendor}.`,
          managerDemoUser.id,
        ]
      );

      const assetId = assetRes.rows[0].id;
      assetIdsByTag.set(a.tag, assetId);

      // Lifecycle 1: Registered on purchase date
      await client.query(
        `INSERT INTO asset_lifecycle_events (
          asset_id, event_type, to_department_id, new_status, notes, performed_by, created_at, is_demo
        ) VALUES ($1, 'registered', $2, 'active', $3, $4, $5, TRUE)`,
        [
          assetId,
          a.transferredFromDeptIdx !== undefined ? DEMO_DEPARTMENTS[a.transferredFromDeptIdx].id : deptId,
          `Procured from ${a.vendor} and registered into AssetSphere`,
          managerDemoUser.id,
          isoTimestampDaysOffset(-a.purchaseDaysAgo, 9),
        ]
      );

      // Lifecycle 2: Assigned or transferred
      if (a.transferredFromDeptIdx !== undefined) {
        await client.query(
          `INSERT INTO asset_lifecycle_events (
            asset_id, event_type, from_department_id, to_department_id, to_user_id,
            previous_status, new_status, notes, performed_by, created_at, is_demo
          ) VALUES ($1, 'transferred', $2, $3, $4, 'active', 'active', $5, $6, $7, TRUE)`,
          [
            assetId,
            DEMO_DEPARTMENTS[a.transferredFromDeptIdx].id,
            deptId,
            assignedUserId,
            `Provisioned and transferred from IT staging to ${DEMO_DEPARTMENTS[a.deptIdx].name}`,
            managerDemoUser.id,
            isoTimestampDaysOffset(-a.purchaseDaysAgo + 3, 14),
          ]
        );
      } else if (assignedUserId) {
        await client.query(
          `INSERT INTO asset_lifecycle_events (
            asset_id, event_type, to_user_id, to_department_id,
            previous_status, new_status, notes, performed_by, created_at, is_demo
          ) VALUES ($1, 'assigned', $2, $3, 'active', 'active', $4, $5, $6, TRUE)`,
          [
            assetId,
            assignedUserId,
            deptId,
            `Assigned to ${DEMO_USERS[a.userIdx!].full_name}`,
            managerDemoUser.id,
            isoTimestampDaysOffset(-a.purchaseDaysAgo + 2, 11),
          ]
        );
      }

      if (a.status === 'retired' || a.status === 'archived') {
        await client.query(
          `INSERT INTO asset_lifecycle_events (
            asset_id, event_type, from_department_id, previous_status, new_status,
            notes, performed_by, created_at, is_demo
          ) VALUES ($1, $2, $3, 'active', $4, $5, $6, $7, TRUE)`,
          [
            assetId,
            a.status === 'retired' ? 'retired' : 'archived',
            deptId,
            a.status,
            `End-of-life hardware decommissioned after ${a.lifeYears}-year service cycle`,
            adminDemoUser.id,
            isoTimestampDaysOffset(-35, 16),
          ]
        );
      }
    }

    // 4. Maintenance Records (18: 7 completed, 6 upcoming, 5 overdue)
    const maintenanceSeeds: Array<{
      tag: string;
      title: string;
      type: 'preventive' | 'corrective' | 'inspection' | 'upgrade';
      scheduledOffset: number;
      completedOffset: number | null;
      cost: number;
      vendor: string;
      status: 'scheduled' | 'in_progress' | 'completed';
      notes: string;
    }> = [
      // Completed (7) - includes high maintenance spend on TN-SRV-303 and TN-PRT-503
      { tag: 'TN-SRV-301', title: 'Firmware & RAID Controller Patching', type: 'preventive', scheduledOffset: -90, completedOffset: -89, cost: 420, vendor: 'Dell ProSupport', status: 'completed', notes: 'Applied iDRAC and PERC firmware updates during maintenance window.' },
      { tag: 'TN-SRV-303', title: 'Redundant PSU & Backplane Replacement', type: 'corrective', scheduledOffset: -120, completedOffset: -118, cost: 1650, vendor: 'CDW Field Services', status: 'completed', notes: 'Replaced failed 1100W power supply module and backplane cable harness.' },
      { tag: 'TN-SRV-303', title: 'ECC Memory DIMM Diagnostics & Swap', type: 'corrective', scheduledOffset: -45, completedOffset: -43, cost: 1180, vendor: 'Lenovo Premier Support', status: 'completed', notes: 'Replaced 2x 64GB DDR5 ECC modules after single-bit error threshold.' },
      { tag: 'TN-NET-401', title: 'Core Switch IOS-XE Security Upgrade', type: 'upgrade', scheduledOffset: -60, completedOffset: -60, cost: 350, vendor: 'NetSec Partners', status: 'completed', notes: 'Zero-downtime stack switchover completed.' },
      { tag: 'TN-LAP-101', title: 'Battery Health Check & Thermal Service', type: 'preventive', scheduledOffset: -30, completedOffset: -29, cost: 185, vendor: 'Dell Business Care', status: 'completed', notes: 'Cleaned cooling fans and calibrated battery.' },
      { tag: 'TN-PRT-503', title: 'Printhead & Platen Roller Replacement', type: 'corrective', scheduledOffset: -75, completedOffset: -73, cost: 940, vendor: 'Zebra Authorized Service', status: 'completed', notes: 'Resolved thermal barcode misalignment.' },
      { tag: 'TN-INF-701', title: 'Annual UPS Battery Load Test', type: 'inspection', scheduledOffset: -25, completedOffset: -25, cost: 290, vendor: 'APC PowerCare', status: 'completed', notes: 'Runtime verified at 38 minutes under 65% rack load.' },

      // Upcoming within 30 days (6)
      { tag: 'TN-SRV-302', title: 'Quarterly NVMe Array Health Audit', type: 'inspection', scheduledOffset: 5, completedOffset: null, cost: 300, vendor: 'Insight Infrastructure', status: 'scheduled', notes: 'Scheduled SMART wear-level review for CI build cluster.' },
      { tag: 'TN-NET-402', title: 'Firewall HA Failover & Rule Audit', type: 'preventive', scheduledOffset: 9, completedOffset: null, cost: 450, vendor: 'CDW Networking', status: 'scheduled', notes: 'Verify WAN failover SLA and firmware compliance.' },
      { tag: 'TN-LAP-107', title: 'Display Hinge & Keyboard Assembly Repair', type: 'corrective', scheduledOffset: 3, completedOffset: null, cost: 380, vendor: 'HP Care Pack', status: 'in_progress', notes: 'Parts shipped; unit currently at IT repair bench.' },
      { tag: 'TN-INF-702', title: 'Boardroom Audio Calibration & Firmware', type: 'preventive', scheduledOffset: 14, completedOffset: null, cost: 220, vendor: 'AV Systems Pro', status: 'scheduled', notes: 'Pre-quarterly all-hands conference readiness check.' },
      { tag: 'TN-DSK-201', title: 'RAM Expansion (64GB -> 128GB)', type: 'upgrade', scheduledOffset: 18, completedOffset: null, cost: 520, vendor: 'Dell Business', status: 'scheduled', notes: 'Approved engineering build acceleration upgrade.' },
      { tag: 'TN-PRT-501', title: 'Scheduled Fuser & Maintenance Kit', type: 'preventive', scheduledOffset: 24, completedOffset: null, cost: 260, vendor: 'HP Managed Print', status: 'scheduled', notes: 'Preventive 100k-page roller kit.' },

      // Overdue (5)
      { tag: 'TN-SRV-303', title: 'SAS HBA Thermal Sensor Replacement', type: 'corrective', scheduledOffset: -6, completedOffset: null, cost: 620, vendor: 'Lenovo Premier Support', status: 'in_progress', notes: 'Awaiting replacement controller card from depot.' },
      { tag: 'TN-DSK-205', title: 'SSD Boot Drive & Dust Filter Replacement', type: 'corrective', scheduledOffset: -11, completedOffset: null, cost: 240, vendor: 'Internal IT Ops', status: 'scheduled', notes: 'Delayed due to warehouse peak shipping window.' },
      { tag: 'TN-NET-404', title: 'PoE Power Brick & SFP+ Uplink Repair', type: 'corrective', scheduledOffset: -14, completedOffset: null, cost: 195, vendor: 'NetSec Partners', status: 'in_progress', notes: 'Intermittent packet loss on warehouse uplink port.' },
      { tag: 'TN-PRT-503', title: 'Stepper Motor Drive Belt Replacement', type: 'corrective', scheduledOffset: -8, completedOffset: null, cost: 480, vendor: 'Zebra Authorized Service', status: 'scheduled', notes: 'Vendor technician reschedule pending.' },
      { tag: 'TN-NET-405', title: 'Branch VPN Certificate & Fan Inspection', type: 'inspection', scheduledOffset: -19, completedOffset: null, cost: 150, vendor: 'CDW Networking', status: 'scheduled', notes: 'Overdue annual compliance inspection.' },
    ];

    for (const m of maintenanceSeeds) {
      const assetId = assetIdsByTag.get(m.tag);
      if (!assetId) continue;

      await client.query(
        `INSERT INTO maintenance_records (
          asset_id, title, maintenance_type, scheduled_date, completed_date,
          cost, vendor, status, notes, created_by, is_demo
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE)`,
        [
          assetId,
          m.title,
          m.type,
          isoDateDaysOffset(m.scheduledOffset),
          m.completedOffset !== null ? isoDateDaysOffset(m.completedOffset) : null,
          m.cost,
          m.vendor,
          m.status,
          m.notes,
          managerDemoUser.id,
        ]
      );

      const evType =
        m.status === 'completed'
          ? 'maintenance_completed'
          : m.status === 'in_progress'
            ? 'maintenance_started'
            : 'maintenance_scheduled';

      await client.query(
        `INSERT INTO asset_lifecycle_events (
          asset_id, event_type, notes, performed_by, created_at, is_demo
        ) VALUES ($1, $2, $3, $4, $5, TRUE)`,
        [
          assetId,
          evType,
          `${m.title} (${m.type}) — Vendor: ${m.vendor}`,
          managerDemoUser.id,
          isoTimestampDaysOffset(m.completedOffset ?? Math.min(-1, m.scheduledOffset), 13),
        ]
      );
    }

    // 5. Realistic Activity Logs
    const activityEntries = [
      { actor: adminDemoUser, action: 'asset.created', resourceType: 'asset', tag: 'TN-SRV-301', offsetDays: -12, meta: { assetTag: 'TN-SRV-301', category: 'Server' } },
      { actor: managerDemoUser, action: 'asset.transferred', resourceType: 'asset', tag: 'TN-LAP-101', offsetDays: -10, meta: { assetTag: 'TN-LAP-101', toDepartment: 'Engineering' } },
      { actor: managerDemoUser, action: 'maintenance.updated', resourceType: 'maintenance', tag: 'TN-INF-701', offsetDays: -8, meta: { assetTag: 'TN-INF-701', status: 'completed' } },
      { actor: DEMO_USERS[2], action: 'asset.transferred', resourceType: 'asset', tag: 'TN-NET-403', offsetDays: -6, meta: { assetTag: 'TN-NET-403', toDepartment: 'Engineering' } },
      { actor: managerDemoUser, action: 'maintenance.created', resourceType: 'maintenance', tag: 'TN-LAP-107', offsetDays: -4, meta: { assetTag: 'TN-LAP-107', status: 'in_progress' } },
      { actor: DEMO_USERS[3], action: 'asset.transferred', resourceType: 'asset', tag: 'TN-INF-702', offsetDays: -3, meta: { assetTag: 'TN-INF-702', toDepartment: 'Operations' } },
      { actor: adminDemoUser, action: 'asset.retired', resourceType: 'asset', tag: 'TN-SRV-305', offsetDays: -2, meta: { assetTag: 'TN-SRV-305', status: 'retired' } },
      { actor: managerDemoUser, action: 'asset.updated', resourceType: 'asset', tag: 'TN-DSK-201', offsetDays: -1, meta: { assetTag: 'TN-DSK-201', field: 'notes' } },
    ];

    for (const act of activityEntries) {
      await client.query(
        `INSERT INTO activity_logs (
          actor_user_id, actor_email, actor_role, action, resource_type,
          resource_id, status, metadata, created_at, is_demo
        ) VALUES ($1,$2,$3,$4,$5,$6,'success',$7::jsonb,$8,TRUE)`,
        [
          act.actor.id,
          act.actor.email,
          act.actor.role,
          act.action,
          act.resourceType,
          assetIdsByTag.get(act.tag) ?? act.tag,
          JSON.stringify(act.meta),
          isoTimestampDaysOffset(act.offsetDays, 15),
        ]
      );
    }
  });

  // 6. Upload genuine sample PDF documents to Supabase Object Storage (outside SQL transaction)
  let uploadedDocuments = 0;
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const sampleDocs = [
      {
        tag: 'TN-SRV-301',
        docType: 'invoice' as const,
        title: 'PowerEdge R760 Procurement Invoice #INV-8841',
        fileName: 'TN-SRV-301-invoice.pdf',
        lines: [
          'Document Type: Enterprise Procurement Invoice',
          'Asset Tag: TN-SRV-301 | Dell PowerEdge R760',
          'Serial Number: DLPWR-R760-0301',
          'Vendor: Dell Enterprise | Amount: $11,400.00 USD',
          'Department: IT Department (Server Room Rack A1)',
        ],
      },
      {
        tag: 'TN-SRV-301',
        docType: 'warranty' as const,
        title: 'Dell ProSupport Plus 5-Year Warranty Certificate',
        fileName: 'TN-SRV-301-warranty.pdf',
        lines: [
          'Document Type: Hardware Warranty Certificate',
          'Asset Tag: TN-SRV-301 | Coverage: 5 Years ProSupport Plus',
          'Service Tag / Serial: DLPWR-R760-0301',
          'SLA: 4-Hour Mission Critical On-Site Response',
        ],
      },
      {
        tag: 'TN-LAP-101',
        docType: 'invoice' as const,
        title: 'Dell XPS 15 Workstation Invoice #CDW-4092',
        fileName: 'TN-LAP-101-invoice.pdf',
        lines: [
          'Document Type: Hardware Purchase Invoice',
          'Asset Tag: TN-LAP-101 | Dell XPS 15 9530',
          'Vendor: CDW Enterprise | Amount: $2,450.00 USD',
          'Assigned Department: Engineering',
        ],
      },
      {
        tag: 'TN-SRV-303',
        docType: 'maintenance_report' as const,
        title: 'PSU & ECC DIMM Service Completion Report',
        fileName: 'TN-SRV-303-maintenance-report.pdf',
        lines: [
          'Document Type: Corrective Maintenance Service Report',
          'Asset Tag: TN-SRV-303 | Lenovo ThinkSystem SR650 V3',
          'Serviced By: CDW Field Services & Lenovo Premier Support',
          'Summary: Replaced redundant 1100W PSU and 2x 64GB DDR5 ECC DIMMs.',
        ],
      },
      {
        tag: 'TN-NET-401',
        docType: 'warranty' as const,
        title: 'Cisco SmartNet Catalyst 9300 Support Contract',
        fileName: 'TN-NET-401-warranty.pdf',
        lines: [
          'Document Type: Network Hardware Support & Warranty',
          'Asset Tag: TN-NET-401 | Cisco Catalyst 9300-48P',
          'Serial Number: CSC9300-48-0401',
          'Coverage: 5-Year Cisco SmartNet 24x7x4',
        ],
      },
      {
        tag: 'TN-INF-701',
        docType: 'maintenance_report' as const,
        title: 'Annual UPS Battery Load Certification',
        fileName: 'TN-INF-701-ups-inspection.pdf',
        lines: [
          'Document Type: Preventive Inspection Report',
          'Asset Tag: TN-INF-701 | APC SMT3000RM2UC',
          'Vendor: APC PowerCare | Measured Runtime: 38 min @ 65% Load',
          'Result: PASSED',
        ],
      },
    ];

    for (const doc of sampleDocs) {
      const assetId = assetIdsByTag.get(doc.tag);
      if (!assetId) continue;

      const pdfBuffer = buildSamplePdfBuffer(doc.title, doc.lines);
      const storagePath = `demo/assets/${assetId}/${doc.fileName}`;

      try {
        await uploadBufferToStorage({
          bucket: env.documentsBucket,
          path: storagePath,
          buffer: pdfBuffer,
          contentType: 'application/pdf',
        });

        await query(
          `INSERT INTO asset_documents (
            asset_id, document_type, title, file_name, mime_type,
            size_bytes, storage_bucket, storage_path, uploaded_by, is_demo
          ) VALUES ($1,$2,$3,$4,'application/pdf',$5,$6,$7,$8,TRUE)`,
          [
            assetId,
            doc.docType,
            doc.title,
            doc.fileName,
            pdfBuffer.byteLength,
            env.documentsBucket,
            storagePath,
            managerDemoUser.id,
          ]
        );

        await query(
          `INSERT INTO activity_logs (
            actor_user_id, actor_email, actor_role, action, resource_type,
            resource_id, status, metadata, created_at, is_demo
          ) VALUES ($1,$2,$3,'document.uploaded','document',$4,'success',$5::jsonb,$6,TRUE)`,
          [
            managerDemoUser.id,
            managerDemoUser.email,
            managerDemoUser.role,
            assetId,
            JSON.stringify({ assetTag: doc.tag, fileName: doc.fileName, storageBucket: env.documentsBucket }),
            isoTimestampDaysOffset(-2, 11),
          ]
        );

        uploadedDocuments++;
      } catch (err) {
        console.warn(`[DemoSeed] Could not upload sample PDF ${doc.fileName}:`, err instanceof Error ? err.message : err);
      }
    }
  }

  if (triggeredBy) {
    await logActivity({
      actorUserId: triggeredBy.id,
      actorEmail: triggeredBy.email,
      actorRole: triggeredBy.role,
      action: 'demo.seeded',
      resourceType: 'system',
      resourceId: 'technova-demo',
      metadata: {
        departments: DEMO_DEPARTMENTS.length,
        users: DEMO_USERS.length,
        assets: DEMO_ASSETS.length,
        uploadedDocuments,
      },
    });
  }

  const finalStatus = await getDemoStatus();
  return { inserted: finalStatus.counts, uploadedDocuments };
}

export async function clearDemoData(triggeredBy?: { id: string; email: string; role: string }): Promise<{
  removedCounts: DemoStatusSummary['counts'];
}> {
  const pool = getDbPool();
  if (!pool) {
    throw new AppError('Database connection is not configured.', 503, 'DATABASE_UNCONFIGURED');
  }

  await ensureDemoSchema();
  const before = await getDemoStatus();

  if (!before.hasDemoData) {
    return { removedCounts: before.counts };
  }

  // Delete demo files from Supabase Storage first
  const demoDocs = await query<{ storage_bucket: string; storage_path: string }>(
    `SELECT storage_bucket, storage_path FROM asset_documents WHERE is_demo = TRUE`
  );
  for (const doc of demoDocs.rows) {
    await deleteObjectFromStorage(doc.storage_bucket, doc.storage_path).catch((err) => {
      console.warn('[DemoClear] Storage object delete warning:', err instanceof Error ? err.message : err);
    });
  }

  // Delete strictly is_demo = TRUE rows in dependency order; real data (is_demo = FALSE) is preserved
  await withTransaction(async (client) => {
    await client.query(`DELETE FROM activity_logs WHERE is_demo = TRUE`);
    await client.query(`DELETE FROM asset_documents WHERE is_demo = TRUE`);
    await client.query(`DELETE FROM maintenance_records WHERE is_demo = TRUE`);
    await client.query(`DELETE FROM asset_lifecycle_events WHERE is_demo = TRUE`);
    await client.query(`DELETE FROM assets WHERE is_demo = TRUE`);
    await client.query(`DELETE FROM users WHERE is_demo = TRUE`);
    await client.query(`DELETE FROM departments WHERE is_demo = TRUE`);
  });

  if (triggeredBy) {
    await logActivity({
      actorUserId: triggeredBy.id,
      actorEmail: triggeredBy.email,
      actorRole: triggeredBy.role,
      action: 'demo.cleared',
      resourceType: 'system',
      resourceId: 'technova-demo',
      metadata: { removed: before.counts },
    });
  }

  return { removedCounts: before.counts };
}
