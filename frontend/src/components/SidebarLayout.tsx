import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  Building2,
  Cloud,
  FileText,
  GitCommitHorizontal,
  LayoutDashboard,
  Menu,
  MonitorSmartphone,
  Settings,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { StatusBadge } from './StatusBadge';

const CORE_NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/assets', label: 'Assets', icon: MonitorSmartphone },
  { to: '/lifecycle', label: 'Lifecycle', icon: GitCommitHorizontal },
  { to: '/maintenance', label: 'Maintenance', icon: Wrench },
  { to: '/departments', label: 'Departments', icon: Building2 },
  { to: '/documents', label: 'Documents', icon: FileText },
];

const OPS_NAV = [
  { to: '/cloud', label: 'Cloud Infrastructure & Operations', icon: Cloud },
  { to: '/logs', label: 'Activity Logs', icon: Activity, requiresLogAccess: true },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function SidebarLayout() {
  const { user, permissions } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleOps = OPS_NAV.filter(
    (item) => !item.requiresLogAccess || permissions?.canViewLogs
  );

  const renderLink = (item: { to: string; label: string; icon: typeof Cloud; end?: boolean }) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={() => setMobileOpen(false)}
        className={({ isActive }) =>
          `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors ${
            isActive
              ? 'bg-white text-[#533416] font-semibold border border-[#DCC9AC] border-l-2 border-l-[#CE7F20]'
              : 'text-[#664A2E] font-medium border border-transparent hover:bg-[#EEDFC7]/70 hover:text-[#533416]'
          }`
        }
      >
        {({ isActive }) => (
          <>
            <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#CE7F20]' : 'text-[#87694A]'}`} />
            <span className="truncate">{item.label}</span>
          </>
        )}
      </NavLink>
    );
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#F3E9D8] border-r border-[#E2D0B6] text-[#533416]">
      <div className="flex items-center justify-between px-4 h-12 border-b border-[#E2D0B6]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-6 w-6 items-center justify-center rounded bg-[#533416] text-[#EEDFC7] border border-[#CE7F20]/40">
            <Cloud className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-[#533416]">AssetSphere</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded p-1 text-[#7A5E40] hover:text-[#533416]"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 px-2.5 py-3 space-y-5 overflow-y-auto">
        <div>
          <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8C7052]">
            Asset Management
          </p>
          <div className="space-y-0.5">{CORE_NAV.map(renderLink)}</div>
        </div>

        <div>
          <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8C7052]">
            Cloud & Governance
          </p>
          <div className="space-y-0.5">{visibleOps.map(renderLink)}</div>
        </div>
      </nav>

      <div className="border-t border-[#E2D0B6] p-3 bg-[#EEDFC7]/65">
        {user && (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#533416] truncate">{user.full_name}</p>
              <StatusBadge value={user.role} />
            </div>
            <p className="text-[11px] text-[#7A5E40] truncate">{user.email}</p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FAF6F0]">
      <aside className="hidden lg:block lg:w-60 lg:shrink-0 lg:fixed lg:inset-y-0">
        {renderSidebarContent()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#2A1B0C]/35"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 w-60 max-w-full">{renderSidebarContent()}</aside>
        </div>
      )}

      <div className="flex-1 flex flex-col lg:pl-60 min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E5D7C3] bg-white px-4 sm:px-8 h-12">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-md border border-[#D8C6AC] p-1.5 text-[#533416] hover:bg-[#F7EFE2]"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="hidden sm:inline-block text-xs font-medium text-[#7A5E40]">
              Enterprise Asset Lifecycle & Cloud Operations
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-[#533416]">
            {user?.department_name && (
              <span className="hidden md:inline-flex items-center rounded border border-[#DFCEB4] bg-[#FBF5EC] px-2 py-0.5 text-[11px] font-medium text-[#533416]">
                {user.department_name}
              </span>
            )}
            {user && <StatusBadge value={user.role} />}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
