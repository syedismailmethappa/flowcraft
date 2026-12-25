import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { CommandPalette } from './components/CommandPalette';
import { ToastContainer } from './components/ToastContainer';
import { ActivityPage } from './pages/ActivityPage';
import {
  ForgotPasswordPage,
  ResetPasswordPage,
  SignInPage,
  SignUpPage,
  VerifyEmailPage,
} from './pages/AuthPages';
import { CredentialsPage } from './pages/CredentialsPage';
import { DocsPage } from './pages/DocsPage';
import { ExecutionsPage } from './pages/ExecutionsPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { LandingPage } from './pages/LandingPage';
import { OverviewPage } from './pages/OverviewPage';
import { SchedulesPage } from './pages/SchedulesPage';
import { SettingsPage } from './pages/SettingsPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { WebhooksPage } from './pages/WebhooksPage';
import { WorkflowEditorPage } from './pages/WorkflowEditorPage';
import { WorkflowsPage } from './pages/WorkflowsPage';
import { checkBackendHealth } from './services/api';
import { useAppStore } from './stores/appStore';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 15000,
    },
  },
});

function BootstrapEffects() {
  const theme = useAppStore((s) => s.theme);
  const accessToken = useAppStore((s) => s.accessToken);
  const previewSession = useAppStore((s) => s.previewSession);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    void checkBackendHealth();
  }, []);

  // On full page refresh inside /app/* without an active session, redirect to Sign In / Sign Up (/)
  useEffect(() => {
    const navEntries = performance.getEntriesByType?.('navigation') as PerformanceNavigationTiming[] | undefined;
    const isReload = navEntries?.[0]?.type === 'reload';
    if (isReload && location.pathname.startsWith('/app') && !accessToken && !previewSession) {
      navigate('/', { replace: true });
    }
    // Run only once on initial mount after reload
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const accessToken = useAppStore((s) => s.accessToken);
  const previewSession = useAppStore((s) => s.previewSession);
  if (!accessToken && !previewSession) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <BootstrapEffects />
          <Routes>
            <Route path="/" element={<LandingPage />} />

            <Route path="/auth/sign-in" element={<SignInPage />} />
            <Route path="/auth/sign-up" element={<SignUpPage />} />
            <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/auth/reset-password" element={<ResetPasswordPage />} />
            <Route path="/auth/verify-email" element={<VerifyEmailPage />} />

            <Route path="/app" element={<RequireAuth><WorkflowEditorPage /></RequireAuth>} />
            <Route path="/app/overview" element={<RequireAuth><OverviewPage /></RequireAuth>} />
            <Route path="/app/workflows" element={<RequireAuth><WorkflowsPage /></RequireAuth>} />
            <Route path="/app/workflows/new" element={<RequireAuth><WorkflowEditorPage /></RequireAuth>} />
            <Route path="/app/workflows/:id" element={<RequireAuth><WorkflowEditorPage /></RequireAuth>} />
            <Route path="/app/templates" element={<RequireAuth><TemplatesPage /></RequireAuth>} />
            <Route path="/app/executions" element={<RequireAuth><ExecutionsPage /></RequireAuth>} />
            <Route path="/app/integrations" element={<RequireAuth><IntegrationsPage /></RequireAuth>} />
            <Route path="/app/credentials" element={<RequireAuth><CredentialsPage /></RequireAuth>} />
            <Route path="/app/webhooks" element={<RequireAuth><WebhooksPage /></RequireAuth>} />
            <Route path="/app/schedules" element={<RequireAuth><SchedulesPage /></RequireAuth>} />
            <Route path="/app/activity" element={<RequireAuth><ActivityPage /></RequireAuth>} />
            <Route path="/app/settings" element={<SettingsPage />} />
            <Route path="/app/docs" element={<RequireAuth><DocsPage /></RequireAuth>} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <CommandPalette />
          <ToastContainer />
        </BrowserRouter>
      </QueryClientProvider>
    </MotionConfig>
  );
}
