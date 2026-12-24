import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SidebarLayout } from './components/SidebarLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ActivityLogsPage } from './pages/ActivityLogsPage';
import { AssetDetailPage } from './pages/AssetDetailPage';
import { AssetsPage } from './pages/AssetsPage';
import { CloudInfrastructurePage } from './pages/CloudInfrastructurePage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { LifecyclePage } from './pages/LifecyclePage';
import { MaintenancePage } from './pages/MaintenancePage';
import { OverviewPage } from './pages/OverviewPage';
import { SettingsPage } from './pages/SettingsPage';

function AppRoutes() {
  const { permissions } = useAuth();

  return (
    <Routes>
      <Route element={<SidebarLayout />}>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/assets" element={<AssetsPage />} />
        <Route path="/assets/:id" element={<AssetDetailPage />} />
        <Route path="/lifecycle" element={<LifecyclePage />} />
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/departments" element={<DepartmentsPage />} />
        <Route path="/documents" element={<DocumentsPage />} />
        <Route path="/cloud" element={<CloudInfrastructurePage />} />
        <Route
          path="/logs"
          element={permissions?.canViewLogs ? <ActivityLogsPage /> : <Navigate to="/" replace />}
        />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
