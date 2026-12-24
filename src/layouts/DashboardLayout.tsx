import { motion } from 'framer-motion';
import {
  Activity,
  Bell,
  BookOpen,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  PlaySquare,
  Plug,
  Plus,
  Search,
  Settings,
  Sun,
  User,
  Webhook,
  Workflow,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BackendStatusBanner } from '../components/BackendStatusBanner';
import { BrandMark } from '../components/BrandMark';
import { authApi } from '../services/api';
import { useAppStore } from '../stores/appStore';

const NAV_ITEMS = [
  { to: '/app', label: 'Studio Canvas', icon: Workflow, end: true },
  { to: '/app/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/app/workflows', label: 'Workflows', icon: Layers },
  { to: '/app/templates', label: 'Templates', icon: LayoutGrid },
  { to: '/app/executions', label: 'Executions', icon: PlaySquare },
  { to: '/app/integrations', label: 'Integrations', icon: Plug },
  { to: '/app/credentials', label: 'Credentials', icon: KeyRound },
  { to: '/app/webhooks', label: 'Webhooks', icon: Webhook },
  { to: '/app/schedules', label: 'Schedules', icon: CalendarClock },
  { to: '/app/activity', label: 'Activity', icon: Activity },
  { to: '/app/settings', label: 'Settings', icon: Settings },
  { to: '/app/docs', label: 'Documentation', icon: BookOpen },
];

const BOTTOM_NAV_TABS = [
  { to: '/app', label: 'Studio', icon: Workflow, end: true },
  { to: '/app/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/app/workflows', label: 'Workflows', icon: Layers },
  { to: '/app/executions', label: 'Runs', icon: PlaySquare },
];

const SECONDARY_ROUTES = [
  '/app/integrations',
  '/app/credentials',
  '/app/webhooks',
  '/app/schedules',
  '/app/activity',
  '/app/settings',
  '/app/docs',
];

export function DashboardLayout({ title, children }: { title?: string; children: ReactNode }) {
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const mobileNavOpen = useAppStore((s) => s.mobileNavOpen);
  const setMobileNavOpen = useAppStore((s) => s.setMobileNavOpen);
  const setCommandOpen = useAppStore((s) => s.setCommandOpen);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const user = useAppStore((s) => s.user);
  const refreshToken = useAppStore((s) => s.refreshToken);
  const clearSession = useAppStore((s) => s.clearSession);
  const backendHealth = useAppStore((s) => s.backendHealth);
  const pushToast = useAppStore((s) => s.pushToast);

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const isSecondaryActive = SECONDARY_ROUTES.some((path) => location.pathname.startsWith(path));

  const handleLogout = async () => {
    setProfileOpen(false);
    try {
      if (backendHealth.status === 'ok' && refreshToken) {
        await authApi.logout(refreshToken);
      }
    } catch {
      // clear local session regardless
    }
    clearSession();
    pushToast({ title: 'Signed out', variant: 'info' });
    navigate('/');
  };

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip flex surface-base">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r surface-sidebar dark:bg-[#0D1017]/95 dark:border-white/[0.07] shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[244px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--fc-border)]">
          <Link to="/app" className="flex items-center gap-2.5 min-w-0 whitespace-nowrap shrink-0">
            <BrandMark className="w-6 h-6 shrink-0" />
            {!sidebarCollapsed && (
              <span className="text-sm font-semibold tracking-tight text-[var(--fc-text)]">
                X8N AI
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={toggleSidebar}
            className="p-1.5 rounded-md text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] transition-colors"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 flex flex-col gap-0.5">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={sidebarCollapsed ? label : undefined}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium transition-all whitespace-nowrap border ${
                  isActive
                    ? 'bg-gradient-to-r from-[#EA4B71]/18 to-[#F5A623]/14 text-[#EA4B71] dark:text-white border-[#EA4B71]/40 dark:shadow-[0_0_20px_-8px_rgba(234,75,113,0.55)]'
                    : 'border-transparent text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)]'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">{label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-[var(--fc-border)]">
          {!sidebarCollapsed ? (
            <div className="text-xs text-[var(--fc-text-muted)] space-y-1 px-1">
              <p className="font-medium text-[var(--fc-text)]">
                {backendHealth.status === 'ok'
                  ? 'Backend Connected'
                  : backendHealth.status === 'error'
                    ? 'Backend Error'
                    : 'Local Preview Mode'}
              </p>
              <p className="font-mono-tabular text-[11px] text-[var(--fc-text-subtle)] truncate">
                {backendHealth.status === 'ok'
                  ? `${backendHealth.database} · ${backendHealth.execution_mode}`
                  : backendHealth.status === 'error'
                    ? `HTTP ${backendHealth.httpStatus ?? 'ERR'}`
                    : 'Django server offline'}
              </p>
            </div>
          ) : (
            <div
              className="flex justify-center"
              title={
                backendHealth.status === 'ok'
                  ? 'Backend Connected'
                  : backendHealth.status === 'error'
                    ? 'Backend Error'
                    : 'Local Preview Mode'
              }
            >
              <span
                className={`text-[10px] font-mono-tabular font-semibold ${
                  backendHealth.status === 'ok'
                    ? 'text-[#22C55E]'
                    : backendHealth.status === 'error'
                      ? 'text-[#EF4444]'
                      : 'text-[#F59E0B]'
                }`}
              >
                {backendHealth.status === 'ok' ? 'API' : backendHealth.status === 'error' ? 'ERR' : 'PRV'}
              </span>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden flex">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileNavOpen(false)}
          />
          <motion.aside
            initial={{ x: -280 }}
            animate={{ x: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-[280px] max-w-[85vw] h-full surface-sidebar border-r flex flex-col shadow-2xl"
          >
            <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--fc-border)] shrink-0">
              <Link to="/app" onClick={() => setMobileNavOpen(false)} className="flex items-center gap-2.5">
                <BrandMark className="w-6 h-6 shrink-0" />
                <span className="text-sm font-semibold text-[var(--fc-text)]">X8N AI</span>
              </Link>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)]"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Connection Status Pill in Drawer */}
            <div className="px-4 py-2 border-b border-[var(--fc-border)] bg-[var(--fc-elevated)]/40 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--fc-text-muted)]">Status:</span>
                <span
                  className={`font-medium ${
                    backendHealth.status === 'ok'
                      ? 'text-[#16A34A] dark:text-[#22C55E]'
                      : backendHealth.status === 'error'
                        ? 'text-[#DC2626] dark:text-[#EF4444]'
                        : 'text-[#D97706] dark:text-[#F59E0B]'
                  }`}
                >
                  {backendHealth.status === 'ok'
                    ? 'Backend Online'
                    : backendHealth.status === 'error'
                      ? 'Connection Error'
                      : 'Local Preview'}
                </span>
              </div>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-3 flex flex-col gap-1">
              {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[#EA4B71]/16 text-[#EA4B71] dark:text-[#FFB3C7]'
                        : 'text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)]'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </NavLink>
              ))}
            </nav>

            <div className="p-3 border-t border-[var(--fc-border)] surface-card shrink-0 space-y-2">
              <div className="flex items-center justify-between px-1">
                <div className="min-w-0 pr-2">
                  <p className="text-xs font-semibold text-[var(--fc-text)] truncate">
                    {user ? user.full_name || user.email : 'Guest Preview'}
                  </p>
                  <p className="text-[11px] text-[var(--fc-text-muted)] truncate">
                    {user ? user.email : 'Local Session'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[var(--fc-border)] text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] shrink-0"
                  aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>

              {user ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 min-h-[40px] rounded-lg text-xs font-medium text-[#DC2626] dark:text-[#EF4444] border border-[#DC2626]/20 hover:bg-[#DC2626]/10 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              ) : (
                <Link
                  to="/auth/sign-in"
                  onClick={() => setMobileNavOpen(false)}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 min-h-[40px] rounded-lg text-xs font-medium text-white bg-[#EA4B71] hover:bg-[#D63B61] transition-colors"
                >
                  <User className="w-3.5 h-3.5" />
                  Sign In
                </Link>
              )}
            </div>
          </motion.aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <BackendStatusBanner />

        <header className="h-14 sm:h-16 px-3 sm:px-6 border-b border-[var(--fc-border)] dark:border-white/[0.07] surface-base/90 dark:bg-[#0B0D12]/85 backdrop-blur-xl sticky top-0 z-30 flex items-center justify-between gap-2 sm:gap-3 w-full">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            {title && (
              <h1 className="text-sm sm:text-base font-semibold text-[var(--fc-text)] truncate max-w-[130px] xs:max-w-[180px] sm:max-w-none">
                {title}
              </h1>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="hidden sm:inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-[var(--fc-border)] bg-[var(--fc-card)] text-xs text-[var(--fc-text-muted)] hover:border-[var(--fc-border-strong)] transition-colors whitespace-nowrap shrink-0"
              aria-label="Open search and command palette"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search...</span>
              <kbd className="font-mono-tabular text-[10px] text-[var(--fc-text-subtle)] pl-1">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] transition-colors"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 surface-card rounded-xl shadow-2xl p-4 z-50">
                  <p className="text-xs font-semibold text-[var(--fc-text)]">Notifications</p>
                  <p className="text-xs text-[var(--fc-text-muted)] mt-2 leading-relaxed">
                    {backendHealth.status === 'ok'
                      ? 'No unread notifications in your workspace.'
                      : 'Connect the Django backend to receive real execution alerts and webhook events.'}
                  </p>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-1.5 sm:px-2 py-1.5 rounded-lg text-xs text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
                aria-label="Account menu"
              >
                <span className="w-7 h-7 rounded-lg bg-[#EA4B71]/18 text-[#EA4B71] dark:text-[#FFB3C7] flex items-center justify-center shrink-0">
                  <User className="w-3.5 h-3.5" />
                </span>
                <span className="hidden md:inline max-w-[120px] truncate">
                  {user ? user.full_name || user.email : 'Guest Preview'}
                </span>
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 surface-card rounded-xl shadow-2xl p-2 z-50">
                  <div className="px-3 py-2 border-b border-[var(--fc-border)]">
                    <p className="text-xs font-semibold text-[var(--fc-text)] truncate">
                      {user ? user.full_name || 'Authenticated User' : 'Local Preview Session'}
                    </p>
                    <p className="text-[11px] text-[var(--fc-text-muted)] truncate">
                      {user ? user.email : 'Sign in when Django is online'}
                    </p>
                  </div>
                  <Link
                    to="/app/settings"
                    onClick={() => setProfileOpen(false)}
                    className="mt-1 flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-[var(--fc-text)] hover:bg-[var(--fc-elevated)]"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Settings
                  </Link>
                  {user ? (
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-[#DC2626] dark:text-[#EF4444] hover:bg-[var(--fc-elevated)]"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out
                    </button>
                  ) : (
                    <Link
                      to="/auth/sign-in"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-[#EA4B71] dark:text-[#FFB3C7] hover:bg-[var(--fc-elevated)]"
                    >
                      <User className="w-3.5 h-3.5" />
                      Sign In
                    </Link>
                  )}
                </div>
              )}
            </div>

            <Link
              to="/app/workflows/new"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 min-h-[38px] rounded-xl bg-gradient-to-r from-[#EA4B71] to-[#F5A623] hover:from-[#D63B61] hover:to-[#DF9112] text-white text-xs font-semibold shadow-[0_0_20px_-6px_rgba(234,75,113,0.72)] transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Create Workflow</span>
              <span className="sm:hidden">New</span>
            </Link>
          </div>
        </header>

        {/* Main Content with subtle architectural depth backdrop & mobile bottom bar clearance */}
        <main className="flex-1 p-3.5 sm:p-5 lg:p-6 min-w-0 pb-24 lg:pb-6 dark:bg-[radial-gradient(ellipse_75%_45%_at_50%_-10%,rgba(234,75,113,0.09),transparent_68%)]">{children}</main>
      </div>

      {/* Fixed Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 w-full z-40 surface-card border-t border-[var(--fc-border)] bg-[var(--fc-sidebar)]/95 backdrop-blur-md px-1.5 pt-1 grid grid-cols-5 items-center pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        {BOTTOM_NAV_TABS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center min-h-[46px] py-1 px-1 rounded-xl text-[10px] font-medium transition-colors ${
                isActive
                  ? 'text-[#EA4B71] dark:text-[#FFB3C7]'
                  : 'text-[var(--fc-text-muted)] hover:text-[var(--fc-text)]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.2]' : ''}`} />
                <span className="mt-1 tracking-tight truncate max-w-[54px]">{label}</span>
              </>
            )}
          </NavLink>
        ))}

        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className={`flex flex-col items-center justify-center min-h-[46px] py-1 px-1 rounded-xl text-[10px] font-medium transition-colors ${
            isSecondaryActive
              ? 'text-[#EA4B71] dark:text-[#FFB3C7]'
              : 'text-[var(--fc-text-muted)] hover:text-[var(--fc-text)]'
          }`}
          aria-label="Open full workspace navigation"
        >
          <div className="relative">
            <Menu className="w-5 h-5" />
            {isSecondaryActive && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#EA4B71]" />
            )}
          </div>
          <span className="mt-1 tracking-tight">More</span>
        </button>
      </nav>
    </div>
  );
}
