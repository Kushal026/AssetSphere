import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../lib/api';
import { UserPermissions, UserProfile } from '../types';

const DEFAULT_ADMIN_USER: UserProfile = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'admin@assetsphere.local',
  full_name: 'Administrator',
  role: 'administrator',
  department_id: null,
  department_name: null,
  job_title: 'System Administrator',
  is_active: true,
  created_at: new Date(0).toISOString(),
  updated_at: new Date(0).toISOString(),
};

const DEFAULT_ADMIN_PERMISSIONS: UserPermissions = {
  canManageAssets: true,
  canManageMaintenance: true,
  canUploadDocuments: true,
  canViewLogs: true,
  canManageUsers: true,
  canManageDepartments: true,
  canTriggerBackup: true,
  canRestoreBackup: true,
};

interface AuthContextValue {
  user: UserProfile;
  permissions: UserPermissions;
  loading: boolean;
  error: string | null;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile>(DEFAULT_ADMIN_USER);
  const [permissions, setPermissions] = useState<UserPermissions>(DEFAULT_ADMIN_PERMISSIONS);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const profileFetchRef = useRef<Promise<UserProfile | null> | null>(null);

  const loadBackendProfile = useCallback(async (): Promise<UserProfile | null> => {
    if (profileFetchRef.current) {
      return profileFetchRef.current;
    }

    const promise = (async () => {
      try {
        setError(null);
        const data = await apiRequest<{ user: UserProfile; permissions: UserPermissions }>('/auth/me');
        setUser(data.user);
        setPermissions(data.permissions);
        return data.user;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load profile from backend API';
        setError(msg);
        return null;
      } finally {
        profileFetchRef.current = null;
        setLoading(false);
      }
    })();

    profileFetchRef.current = promise;
    return promise;
  }, []);

  useEffect(() => {
    void loadBackendProfile();
  }, [loadBackendProfile]);

  return (
    <AuthContext.Provider
      value={{
        user,
        permissions,
        loading,
        error,
        refreshProfile: async () => {
          await loadBackendProfile();
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
