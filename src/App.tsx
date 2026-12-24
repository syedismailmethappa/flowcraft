import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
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

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    void checkBackendHealth();
  }, []);

  return null;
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

            <Route path="/app" element={<WorkflowEditorPage />} />
            <Route path="/app/overview" element={<OverviewPage />} />
            <Route path="/app/workflows" element={<WorkflowsPage />} />
            <Route path="/app/workflows/new" element={<WorkflowEditorPage />} />
            <Route path="/app/workflows/:id" element={<WorkflowEditorPage />} />
            <Route path="/app/templates" element={<TemplatesPage />} />
            <Route path="/app/executions" element={<ExecutionsPage />} />
            <Route path="/app/integrations" element={<IntegrationsPage />} />
            <Route path="/app/credentials" element={<CredentialsPage />} />
            <Route path="/app/webhooks" element={<WebhooksPage />} />
            <Route path="/app/schedules" element={<SchedulesPage />} />
            <Route path="/app/activity" element={<ActivityPage />} />
            <Route path="/app/settings" element={<SettingsPage />} />
            <Route path="/app/docs" element={<DocsPage />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <CommandPalette />
          <ToastContainer />
        </BrowserRouter>
      </QueryClientProvider>
    </MotionConfig>
  );
}
