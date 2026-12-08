import React, { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Package,
  FileText,
  ShieldCheck,
  ClipboardCheck,
  Lightbulb,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  User,
} from 'lucide-react';
import { EcoLogo } from '@/components/ui/eco-logo';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
import { useWorkspace } from '@/context/WorkspaceContext';
import { productsService, settingsService } from '@/api/services';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', to: '/workspace', icon: LayoutDashboard, end: true },
  { label: 'Products', to: '/workspace/products', icon: Package },
  { label: 'Documents', to: '/workspace/documents', icon: FileText },
  { label: 'Validation', to: '/workspace/validation', icon: ShieldCheck },
  { label: 'Assessment', to: '/workspace/assessment', icon: ClipboardCheck },
  { label: 'Recommendations', to: '/workspace/recommendations', icon: Lightbulb },
  { label: 'Settings', to: '/workspace/settings', icon: Settings },
];

function getRouteHeader(pathname: string): { title: string; subtitle: string } {
  if (pathname === '/workspace' || pathname === '/workspace/') {
    return { title: 'Overview', subtitle: 'Your packaging, simplified.' };
  }
  if (pathname.startsWith('/workspace/products/')) {
    return {
      title: 'Product Details',
      subtitle: 'Component summary and expandable attributes',
    };
  }
  const map: Record<string, { title: string; subtitle: string }> = {
    '/workspace/products': {
      title: 'Products',
      subtitle: 'Packaged products and component definitions',
    },
    '/workspace/documents': {
      title: 'Documents',
      subtitle: 'Upload packaging documents for automatic extraction',
    },
    '/workspace/validation': {
      title: 'Validation',
      subtitle: 'Identify missing, invalid, conflicting, and expired packaging data',
    },
    '/workspace/assessment': {
      title: 'Assessment',
      subtitle: 'Clear compliance conclusions and next actions',
    },
    '/workspace/recommendations': {
      title: 'Recommendations',
      subtitle: 'Actionable steps from identified compliance gaps',
    },
    '/workspace/settings': {
      title: 'Settings',
      subtitle: 'Profile, organization, and appearance',
    },
  };
  return map[pathname] || { title: 'EcoTrace', subtitle: 'Your packaging, simplified.' };
}

export function WorkspaceLayout() {
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { selectedProductId, setSelectedProductId, apiMode, switchApiMode } = useWorkspace();

  const { data: products = [] } = useQuery({
    queryKey: ['products'],
    queryFn: productsService.list,
  });

  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: settingsService.get,
  });

  const headerMeta = useMemo(() => getRouteHeader(location.pathname), [location.pathname]);

  const SidebarContent = ({ mobile = false }: { mobile?: boolean }) => {
    const isCollapsed = mobile ? false : sidebarCollapsed;
    return (
      <div className="flex h-full flex-col bg-surface border-r border-border">
        <div className="flex h-14 items-center justify-between border-b border-border px-3.5">
          <Link to="/" onClick={() => setMobileOpen(false)} className="focus:outline-none">
            <EcoLogo collapsed={isCollapsed} />
          </Link>
          {mobile ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMobileOpen(false)}
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:inline-flex"
            >
              {isCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>
          )}
        </div>

        <nav className="flex-1 px-2.5 py-4 space-y-1" aria-label="Workspace navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                title={isCollapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-accent text-primary'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    isCollapsed && 'justify-center px-2'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          {!isCollapsed ? (
            <Link
              to="/workspace/settings"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted transition-colors"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
                <User className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-foreground">
                  {settings?.userProfile.fullName || 'Workspace Profile'}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {settings?.organization.name || 'Configure organization'}
                </p>
              </div>
            </Link>
          ) : (
            <div className="flex justify-center">
              <Link
                to="/workspace/settings"
                aria-label="User profile"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-primary"
              >
                <User className="h-4 w-4" />
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <aside
        className={cn(
          'hidden md:block shrink-0 transition-all duration-200',
          sidebarCollapsed ? 'w-[64px]' : 'w-56'
        )}
      >
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-60 max-w-[80vw] h-full">
            <SidebarContent mobile />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden shrink-0"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </Button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-base sm:text-lg font-semibold text-foreground">
                    {headerMeta.title}
                  </h1>
                  {apiMode === 'mock' && (
                    <button
                      type="button"
                      onClick={() => switchApiMode('live')}
                      title="Mock mode active — click to switch back to Live API"
                      className="rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-warning hover:bg-warning/20"
                    >
                      Mock Mode
                    </button>
                  )}
                </div>
                <p className="truncate text-xs text-muted-foreground">{headerMeta.subtitle}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {products.length > 1 && (
                <div className="w-40 sm:w-52">
                  <NativeSelect
                    aria-label="Select product"
                    value={selectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    className="h-8 text-xs"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.volumeLabel})
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              )}

              <ThemeToggle className="h-8 w-8" />

              <Link
                to="/workspace/settings"
                aria-label="User profile and settings"
                className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <User className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
