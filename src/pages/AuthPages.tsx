import { Eye, EyeOff, Loader2, RefreshCw, ServerOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { authApi, checkBackendHealth, extractApiError } from '../services/api';
import { useAppStore } from '../stores/appStore';

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const health = useAppStore((s) => s.backendHealth);
  const apiOrigin = useAppStore((s) => s.apiOrigin);
  const [checking, setChecking] = useState(false);

  const handleRetry = async () => {
    setChecking(true);
    await checkBackendHealth();
    setChecking(false);
  };

  return (
    <div className="min-h-screen surface-base flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center mb-8">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark className="w-7 h-7" />
            <span className="text-lg font-semibold tracking-tight text-[var(--fc-text)]">FlowCraft AI</span>
          </Link>
        </div>

        <div className="surface-card rounded-2xl p-6 sm:p-8 shadow-xl">
          <h1 className="text-xl font-semibold text-[var(--fc-text)]">{title}</h1>
          <p className="text-sm text-[var(--fc-text-muted)] mt-1.5">{subtitle}</p>

          {health.status !== 'ok' && (
            <div className="mt-5 p-3 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/25 text-xs text-[var(--fc-text)] flex items-start gap-2.5">
              <ServerOff className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B] shrink-0 mt-0.5" />
              <div className="space-y-1.5 min-w-0 flex-1">
                <p className="font-medium">
                  {health.status === 'degraded'
                    ? 'Django online (degraded)'
                    : health.status === 'error'
                      ? `Django backend error${health.httpStatus ? ` (HTTP ${health.httpStatus})` : ''}`
                      : 'Django backend offline'}
                </p>
                <p className="text-[var(--fc-text-muted)] break-words">
                  {health.status === 'degraded'
                    ? `Sign-in is available, but Redis is unreachable (${health.execution_mode ?? 'celery'} mode).`
                    : health.status === 'error'
                      ? health.error
                      : `Authentication requires the local Django server at ${apiOrigin}.`}
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handleRetry()}
                    disabled={checking}
                    className="inline-flex items-center gap-1 font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
                    <span>{checking ? 'Checking...' : 'Retry'}</span>
                  </button>
                  <Link to="/app/settings" className="text-[#7C3AED] dark:text-[#A78BFA] underline">
                    Backend URL
                  </Link>
                  <Link to="/app" className="text-[var(--fc-text-muted)] underline">
                    Preview mode
                  </Link>
                </div>
              </div>
            </div>
          )}

          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function SignInPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setSession = useAppStore((s) => s.setSession);
  const health = useAppStore((s) => s.backendHealth);
  const pushToast = useAppStore((s) => s.pushToast);
  const navigate = useNavigate();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.includes('@') || password.length < 6) {
      setError('Enter a valid email address and password.');
      return;
    }
    setLoading(true);
    try {
      const data = await authApi.login({ email, password });
      setSession(data.access, data.refresh, data.user);
      pushToast({ title: 'Signed in to workspace', variant: 'success' });
      navigate('/app');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Sign in" subtitle="Access your FlowCraft AI workspace and executions.">
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[var(--fc-text)] mb-1.5">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#8B5CF6]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--fc-text)] mb-1.5">Password</label>
          <div className="relative">
            <input
              type={showPw ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#8B5CF6]"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--fc-text-muted)] hover:text-[var(--fc-text)]"
              aria-label={showPw ? 'Hide password' : 'Show password'}
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
        <div className="flex items-center justify-between text-xs">
          <label className="inline-flex items-center gap-2 text-[var(--fc-text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded accent-[#8B5CF6]"
            />
            <span>Remember me (session memory)</span>
          </label>
          <Link to="/auth/forgot-password" className="text-[#7C3AED] dark:text-[#A78BFA] hover:underline">
            Forgot password?
          </Link>
        </div>

        {error && <p className="text-xs text-[#DC2626] dark:text-[#EF4444]">{error}</p>}

        <button
          type="submit"
          disabled={loading || (health.status !== 'ok' && health.status !== 'degraded')}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-semibold transition-colors disabled:opacity-50"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{health.status === 'ok' || health.status === 'degraded' ? 'Sign In' : 'Backend Required to Sign In'}</span>
        </button>

        <p className="text-xs text-center text-[var(--fc-text-muted)] pt-2">
          Need an account?{' '}
          <Link to="/auth/sign-up" className="text-[#7C3AED] dark:text-[#A78BFA] hover:underline">
            Create one
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

export function SignUpPage() {
  const [fullName, setFullName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const health = useAppStore((s) => s.backendHealth);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (password.length < 10) {
      setError('Password must be at least 10 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.register({
        email,
        full_name: fullName,
        password,
        workspace_name: workspaceName || `${fullName}'s Workspace`,
      });
      setSuccess(res.message || 'Account created. Check the Django console output for your verification link.');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Create account" subtitle="Start with a private isolated workspace.">
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[var(--fc-text)] mb-1.5">Full Name</label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#8B5CF6]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--fc-text)] mb-1.5">Workspace Name</label>
          <input
            type="text"
            value={workspaceName}
            onChange={(e) => setWorkspaceName(e.target.value)}
            placeholder="Personal Automations"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#8B5CF6]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--fc-text)] mb-1.5">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#8B5CF6]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--fc-text)] mb-1.5">Password (min 10 chars)</label>
          <div className="relative">
            <input
              type={showPw ? 'text' : 'password'}
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#8B5CF6]"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--fc-text-muted)]"
              aria-label="Toggle password visibility"
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
        {error && <p className="text-xs text-[#DC2626] dark:text-[#EF4444]">{error}</p>}
        {success && <p className="text-xs text-[#16A34A] dark:text-[#22C55E]">{success}</p>}
        <button
          type="submit"
          disabled={loading || (health.status !== 'ok' && health.status !== 'degraded')}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-semibold transition-colors disabled:opacity-50"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{health.status === 'ok' || health.status === 'degraded' ? 'Create Account' : 'Backend Required to Sign Up'}</span>
        </button>
        <p className="text-xs text-center text-[var(--fc-text-muted)] pt-2">
          Already registered?{' '}
          <Link to="/auth/sign-in" className="text-[#7C3AED] dark:text-[#A78BFA] hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const health = useAppStore((s) => s.backendHealth);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const res = await authApi.requestPasswordReset(email);
      setMessage(res.message);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Forgot password" subtitle="Locally, reset links print directly to the Django console email backend.">
      <form onSubmit={onSubmit} className="space-y-4">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)]"
        />
        {error && <p className="text-xs text-[#DC2626] dark:text-[#EF4444]">{error}</p>}
        {message && <p className="text-xs text-[#16A34A] dark:text-[#22C55E]">{message}</p>}
        <button
          type="submit"
          disabled={loading || (health.status !== 'ok' && health.status !== 'degraded')}
          className="w-full py-2.5 rounded-lg bg-[#8B5CF6] text-white text-sm font-semibold disabled:opacity-50"
        >
          Send Reset Link
        </button>
        <p className="text-xs text-center text-[var(--fc-text-muted)]">
          <Link to="/auth/sign-in" className="text-[#7C3AED] dark:text-[#A78BFA] hover:underline">
            Back to sign in
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [uid, setUid] = useState(params.get('uid') ?? '');
  const [token, setToken] = useState(params.get('token') ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const health = useAppStore((s) => s.backendHealth);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await authApi.confirmPasswordReset({ uid, token, new_password: newPassword });
      setMessage(res.message);
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  return (
    <AuthShell title="Reset password" subtitle="Paste the UID and token from your verification email.">
      <form onSubmit={onSubmit} className="space-y-3">
        <input value={uid} onChange={(e) => setUid(e.target.value)} placeholder="UID" required className="w-full px-3.5 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm font-mono-tabular" />
        <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Token" required className="w-full px-3.5 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm font-mono-tabular" />
        <input type="password" minLength={10} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (min 10 chars)" required className="w-full px-3.5 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm" />
        {error && <p className="text-xs text-[#DC2626] dark:text-[#EF4444]">{error}</p>}
        {message && <p className="text-xs text-[#16A34A] dark:text-[#22C55E]">{message}</p>}
        <button type="submit" disabled={health.status !== 'ok' && health.status !== 'degraded'} className="w-full py-2.5 rounded-lg bg-[#8B5CF6] text-white text-sm font-semibold disabled:opacity-50">
          Confirm Reset
        </button>
      </form>
    </AuthShell>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [status, setStatus] = useState<string>('Submit your verification token from the console email backend.');
  const [error, setError] = useState<string | null>(null);
  const health = useAppStore((s) => s.backendHealth);

  const handleVerify = async () => {
    const uid = params.get('uid') ?? '';
    const token = params.get('token') ?? '';
    setError(null);
    try {
      const res = await authApi.verifyEmail({ uid, token });
      setStatus(res.message);
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  return (
    <AuthShell title="Verify email" subtitle="Confirm your email address to complete account setup.">
      <p className="text-sm text-[var(--fc-text-muted)] mb-4">{status}</p>
      {error && <p className="text-xs text-[#DC2626] dark:text-[#EF4444] mb-4">{error}</p>}
      <button type="button" onClick={handleVerify} disabled={health.status !== 'ok' && health.status !== 'degraded'} className="w-full py-2.5 rounded-lg bg-[#8B5CF6] text-white text-sm font-semibold disabled:opacity-50">
        Verify Email Address
      </button>
    </AuthShell>
  );
}
