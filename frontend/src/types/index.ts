export type UserRole = 'administrator' | 'asset_manager' | 'employee';
export type AssetStatus = 'active' | 'in_maintenance' | 'retired' | 'archived';
export type MaintenanceType = 'preventive' | 'corrective' | 'inspection' | 'upgrade';
export type MaintenanceStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
export type DocumentType = 'invoice' | 'warranty' | 'maintenance_report' | 'image' | 'other';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  department_id: string | null;
  department_name?: string | null;
  job_title: string | null;
  is_active: boolean;
  is_demo?: boolean;
  assigned_assets_count?: number;
  created_at: string;
  updated_at: string;
}

export interface UserPermissions {
  canManageAssets: boolean;
  canManageMaintenance: boolean;
  canUploadDocuments: boolean;
  canViewLogs: boolean;
  canManageUsers: boolean;
  canManageDepartments: boolean;
  canTriggerBackup: boolean;
  canRestoreBackup: boolean;
}

export interface DepreciationSchedulePoint {
  year: number;
  beginningValue: number;
  annualDepreciation: number;
  accumulatedDepreciation: number;
  endingValue: number;
}

export interface DepreciationSummary {
  purchaseCost: number;
  residualValue: number;
  usefulLifeYears: number;
  depreciableBase: number;
  annualDepreciation: number;
  monthlyDepreciation: number;
  elapsedYears: number;
  accumulatedDepreciation: number;
  currentBookValue: number;
  depreciationPercent: number;
  isFullyDepreciated: boolean;
  schedule: DepreciationSchedulePoint[];
}

export interface Asset {
  id: string;
  asset_tag: string;
  name: string;
  category: string;
  model: string;
  manufacturer: string;
  serial_number: string;
  purchase_date: string;
  purchase_cost: number;
  vendor_name: string | null;
  vendor_contact: string | null;
  warranty_expiry: string | null;
  useful_life_years: number;
  residual_value: number;
  status: AssetStatus;
  location: string | null;
  assigned_user_id: string | null;
  assigned_user_name?: string | null;
  assigned_user_email?: string | null;
  department_id: string | null;
  department_name?: string | null;
  notes: string | null;
  is_demo?: boolean;
  created_at: string;
  updated_at: string;
  depreciation: DepreciationSummary;
}

export interface LifecycleEvent {
  id: string;
  asset_id: string;
  asset_tag?: string;
  asset_name?: string;
  asset_category?: string;
  event_type: string;
  from_user_id: string | null;
  to_user_id: string | null;
  from_user_name?: string | null;
  to_user_name?: string | null;
  from_department_id: string | null;
  to_department_id: string | null;
  from_department_name?: string | null;
  to_department_name?: string | null;
  previous_status: string | null;
  new_status: string | null;
  notes: string | null;
  performed_by_name?: string | null;
  performed_by_email?: string | null;
  created_at: string;
}

export interface MaintenanceRecord {
  id: string;
  asset_id: string;
  asset_tag?: string;
  asset_name?: string;
  asset_category?: string;
  asset_status?: AssetStatus;
  title: string;
  maintenance_type: MaintenanceType;
  scheduled_date: string;
  completed_date: string | null;
  cost: number;
  vendor: string | null;
  status: MaintenanceStatus;
  notes: string | null;
  is_overdue?: boolean;
  days_overdue?: number;
  created_by_name?: string | null;
  created_at: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  cost_center: string | null;
  description: string | null;
  asset_count?: number;
  total_asset_cost?: number;
  member_count?: number;
  created_at: string;
}

export interface AssetDocument {
  id: string;
  asset_id: string;
  asset_tag?: string;
  asset_name?: string;
  document_type: DocumentType;
  title: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  storage_bucket: string;
  storage_path: string;
  uploaded_by_name?: string | null;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  actor_user_id: string | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  asset_tag?: string | null;
  asset_name?: string | null;
  status: 'success' | 'failure' | 'denied';
  ip_address: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface BackupRecord {
  id: string;
  backup_type: 'scheduled' | 'manual';
  status: 'in_progress' | 'completed' | 'failed';
  storage_bucket: string | null;
  storage_path: string | null;
  size_bytes: number | null;
  checksum_sha256: string | null;
  row_counts: Record<string, number>;
  error_message: string | null;
  triggered_by_email?: string | null;
  triggered_by_name?: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface DashboardData {
  kpis: {
    totalRegisteredAssets: number;
    assetsInUse: number;
    assetsUnderMaintenance: number;
    retiredAssets: number;
    archivedAssets: number;
    upcomingMaintenance: number;
    overdueMaintenance: number;
    completedMaintenance: number;
    totalMaintenanceSpend: number;
    totalAllMaintenanceSpend: number;
    totalPurchaseValue: number;
    totalCurrentBookValue: number;
    totalAccumulatedDepreciation: number;
  };
  charts: {
    byCategory: {
      category: string;
      count: number;
      purchaseValue: number;
      bookValue: number;
      accumulatedDepreciation: number;
    }[];
    byDepartment: {
      departmentId: string | null;
      department: string;
      count: number;
      purchaseValue: number;
      bookValue: number;
    }[];
    byStatus: {
      status: string;
      label: string;
      count: number;
    }[];
  };
  maintenanceOverview: {
    upcomingList: MaintenanceRecord[];
    overdueList: MaintenanceRecord[];
    recentCompletedList: MaintenanceRecord[];
  };
  recentActivity: ActivityLog[];
  insights: {
    expiringWarrantiesCount: number;
    expiringWarranties: {
      id: string;
      asset_tag: string;
      name: string;
      warranty_expiry: string;
      days_remaining: number;
    }[];
    overdueMaintenanceCount: number;
    overdueMaintenance: {
      id: string;
      asset_id: string;
      asset_tag: string;
      asset_name: string;
      title: string;
      scheduled_date: string;
      days_overdue: number;
    }[];
    highMaintenanceSpendCount: number;
    highMaintenanceSpend: {
      asset_id: string;
      asset_tag: string;
      name: string;
      total_spend: number;
      purchase_cost: number;
      ticket_count: number;
    }[];
    approachingEndOfLifeCount: number;
    approachingEndOfLife: {
      id: string;
      asset_tag: string;
      name: string;
      depreciationPercent: number;
      currentBookValue: number;
      useful_life_years: number;
    }[];
  };
}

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

export interface BackupVerificationResult {
  backupId: string;
  verifiedAt: string;
  storageBucket: string;
  storagePath: string;
  archiveSizeBytes: number;
  expectedChecksum: string;
  actualChecksum: string;
  checksumMatch: boolean;
  snapshotCreatedAt: string;
  rowCounts: Record<string, number>;
  isolatedTestRestorePassed: boolean;
  testTransactionRolledBack: boolean;
}

export interface CloudStatusData {
  timestamp: string;
  telemetryNote: string;
  frontend: {
    configuredPublicUrl: string | null;
    requestOrigin: string | null;
    allowedCorsOrigins: string[];
  };
  backend: {
    status: string;
    provider: string;
    serviceName: string;
    region: string | null;
    gitCommit: string | null;
    nodeVersion: string;
    environment: string;
    stateless: boolean;
    lastCheckedAt: string;
  };
  database: {
    status: 'connected' | 'disconnected' | 'unconfigured';
    latencyMs: number | null;
    serverVersion: string | null;
    lastCheckedAt: string;
    error: string | null;
  };
  tableCounts: {
    assets: number;
    users: number;
    departments: number;
    maintenance_records: number;
    asset_lifecycle_events: number;
    asset_documents: number;
    activity_logs: number;
    backup_records: number;
  } | null;
  storage: {
    provider: string;
    status: 'connected' | 'degraded' | 'unconfigured';
    latencyMs: number | null;
    lastCheckedAt: string;
    documentsBucket: string;
    backupsBucket: string;
    availableBuckets: string[];
    trackedDocumentsCount: number;
    trackedDocumentsBytes: number;
    trackedBackupsCount: number;
    trackedBackupsBytes: number;
    error: string | null;
  };
  authentication: {
    provider: string;
    status: 'connected' | 'degraded' | 'unconfigured';
    projectUrl: string | null;
    latencyMs: number | null;
    lastCheckedAt: string;
    error: string | null;
  };
  backups: {
    lastSuccessfulBackupAt: string | null;
    totalCompleted: number;
    totalFailed: number;
    schedulerEnabled: boolean;
    cronScheduleUtc: string;
    recentBackups: BackupRecord[];
  };
  missingCredentials: string[];
}
