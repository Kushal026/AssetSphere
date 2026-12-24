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
  created_at: string;
  updated_at: string;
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

export interface BackupRowCounts {
  departments: number;
  users: number;
  assets: number;
  asset_lifecycle_events: number;
  maintenance_records: number;
  asset_documents: number;
  activity_logs: number;
}
