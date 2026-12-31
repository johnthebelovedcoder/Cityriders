'use client';

import { useState, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { NoAccess } from './NoAccess';
import { StaffSidebar } from './staff-sidebar';
import { StaffHeader } from './staff-header';
import { StaffBottomNav } from './staff-bottom-nav';
import { GlobalSearch } from './GlobalSearch';
import { isDemoModeEnabled } from '@/lib/deployment-mode';
import { useAuth } from '@/context/auth-context';

const STAFF_ROLES = new Set([
  'ADMINISTRATOR',
  'MANAGER',
  'ACCOUNTANT',
  'DISPATCHER',
  'CEO_EXECUTIVE',
  'CUSTOMER_SERVICE',
]);

function DemoBanner() {
  const { logout } = useAuth();
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    if (isDemoModeEnabled) {
      try { setDemo(localStorage.getItem('cr_mock_mode') === '1'); } catch {}
    }
  }, []);
  if (!demo) return null;
  return (
    <div className="shrink-0 flex items-center justify-between bg-amber-400 px-4 py-1.5 text-xs font-semibold text-amber-900">
      <span>Demo Mode - data shown is not real</span>
      <button
        onClick={() => { void logout({
          title: 'Exit demo mode?',
          description: 'You will be signed out and returned to the login page.',
          confirmLabel: 'Exit demo',
          destructive: true,
        }); }}
        className="rounded px-2 py-0.5 hover:bg-amber-500"
      >
        Exit Demo
      </button>
    </div>
  );
}

export function StaffLayoutClient({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [forbidden, setForbidden] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('cr_sidebar_collapsed') === '1'; } catch { return false; }
  });

  // Show a clear message when the API refuses this page to the signed-in role.
  useEffect(() => {
    const onForbidden = () => setForbidden(true);
    window.addEventListener('cr:forbidden', onForbidden);
    return () => window.removeEventListener('cr:forbidden', onForbidden);
  }, []);
  useEffect(() => { setForbidden(false); }, [pathname]);

  function toggleCollapse() {
    setCollapsed((c) => {
      const next = !c;
      try { localStorage.setItem('cr_sidebar_collapsed', next ? '1' : '0'); } catch {}
      return next;
    });
  }

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      const intendedPath = typeof window === 'undefined'
        ? '/dashboard'
        : `${window.location.pathname}${window.location.search}`;
      const loginUrl = new URL('/login', window.location.origin);
      loginUrl.searchParams.set('reason', 'session-expired');
      loginUrl.searchParams.set('redirect', intendedPath);
      router.replace(`${loginUrl.pathname}${loginUrl.search}`);
    } else if (!STAFF_ROLES.has(user.role)) {
      router.replace(user.role === 'RIDER' ? '/deliveries' : user.role === 'CUSTOMER' ? '/portal' : '/login');
    }
  }, [isLoading, router, user]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  if (isLoading || !user || !STAFF_ROLES.has(user.role)) return null;

  return (
    <div className="flex h-svh overflow-hidden">
      {/* Mobile overlay backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/50 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar - hidden on mobile unless mobileOpen, shown at md+ */}
      <div
        className={`fixed inset-y-0 left-0 z-30 transition-transform md:static md:translate-x-0 md:flex ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <StaffSidebar onClose={() => setMobileOpen(false)} collapsed={collapsed} onCollapse={toggleCollapse} />
      </div>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <StaffHeader onMenuToggle={() => setMobileOpen((o) => !o)} onSearchOpen={() => setSearchOpen(true)} />
        {isDemoModeEnabled && <DemoBanner />}
        <main className="flex-1 overflow-x-hidden overflow-y-auto p-4 pb-24 md:p-6 md:pb-6">{forbidden && pathname !== '/dashboard' ? <NoAccess /> : children}</main>
      </div>
      <StaffBottomNav />
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}

