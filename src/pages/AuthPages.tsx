import { Eye, EyeOff, Loader2, RefreshCw, ServerOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { authApi, checkBackendHealth, extractApiError } from '../services/api';
import { useAppStore } from '../stores/appStore';

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const health = useAppStore((s) => s.backendHealth);
  const apiOrigin = useAppStore((s) => s.apiOrigin);
  const setPreviewSession = useAppStore((s) => s.setPreviewSession);
  const [checking, setChecking] = useState(false);

  const handleRetry = async () => {
    setChecking(true);
    await checkBackendHealth();
    setChecking(false);
  };

  return (
    <div className="relative min-h-[100dvh] w-full max-w-full overflow-x-clip overflow-y-auto bg-[#07080D] text-slate-100 flex flex-col justify-center items-center px-4 py-10">
      {/* Subtle 3D ambient backdrop matching LandingPage */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(55% 45% at 50% 15%, rgba(234, 75, 113, 0.2), transparent 65%), radial-gradient(45% 45% at 25% 70%, rgba(245, 166, 35, 0.14), transparent 70%), radial-gradient(45% 40% at 80% 65%, rgba(255, 179, 199, 0.11), transparent 72%)',
          }}
        />
        <div className="fc-floor-grid absolute inset-x-[-20%] bottom-[-25%] h-[58vh] opacity-55" />
      </div>

      <div className="relative z-10 w-full max-w-md fc-perspective-stage">
        <div className="flex items-center justify-center mb-7">
          <Link to="/" className="flex items-center gap-2.5 group">
            <BrandMark className="w-7 h-7 transition-transform duration-200 group-hover:scale-105" />
            <span className="text-lg font-semibold tracking-tight text-white">X8N</span>
          </Link>
        </div>

        {/* Outer frosted obsidian bezel */}
        <div
          className="rounded-[26px] p-2 sm:p-2.5 border border-white/14"
          style={{
            background: 'linear-gradient(145deg, rgba(71, 85, 105, 0.35), rgba(15, 23, 42, 0.52))',
            boxShadow:
              '0 36px 90px -20px rgba(0, 0, 0, 0.85), 0 0 60px -18px rgba(234, 75, 113, 0.28), inset 0 1px 0 rgba(255, 179, 199, 0.18)',
          }}
        >
          <div className="rounded-[20px] p-6 sm:p-8 bg-[#0E1117]/95 backdrop-blur-xl border border-white/[0.08]">
            <h1 className="text-xl font-semibold text-white tracking-tight">{title}</h1>
            <p className="text-sm text-slate-400 mt-1.5">{subtitle}</p>

            {health.status !== 'ok' && (
              <div className="mt-5 p-3 rounded-xl bg-[#F5A623]/10 border border-[#F5A623]/25 text-xs text-slate-100 flex items-start gap-2.5">
                <ServerOff className="w-4 h-4 text-[#F5A623] shrink-0 mt-0.5" />
                <div className="space-y-1.5 min-w-0 flex-1">
                  <p className="font-medium">
                    {health.status === 'degraded'
                      ? 'Django online (degraded)'
                      : health.status === 'error'
                        ? `Django backend error${health.httpStatus ? ` (HTTP ${health.httpStatus})` : ''}`
                        : 'Django backend offline'}
                  </p>
                  <p className="text-slate-400 break-words">
                    {health.status === 'degraded'
                      ? `Sign-in is available, but Redis is unreachable (${health.execution_mode ?? 'celery'} mode).`
                      : health.status === 'error'
                        ? health.error
                        : `Authentication requires the Django server at ${apiOrigin}.`}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                    <button
                      type="button"
                      onClick={() => void handleRetry()}
                      disabled={checking}
                      className="inline-flex items-center gap-1 font-medium text-[#FFB3C7] hover:underline disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
                      <span>{checking ? 'Checking...' : 'Retry'}</span>
                    </button>
                    <Link to="/app/settings" className="text-[#FFB3C7] underline">
                      Backend URL
                    </Link>
                    <Link
                      to="/app"
                      onClick={() => setPreviewSession(true)}
                      className="text-slate-400 underline"
                    >
                      Preview mode
                    </Link>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-6 [&_label]:text-slate-200 [&_input]:bg-[#080A0F] [&_input]:border-white/12 [&_input]:text-white [&_input]:placeholder:text-slate-500">
              {children}
            </div>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          <Link to="/" className="hover:text-slate-300 transition-colors">
            ← Back to X8N
          </Link>
        </p>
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
    <AuthShell title="Sign in" subtitle="Access your X8N workspace and executions.">
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[var(--fc-text)] mb-1.5">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#EA4B71]"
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
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#EA4B71]"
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
              className="rounded accent-[#EA4B71]"
            />
            <span>Remember me (session memory)</span>
          </label>
          <Link to="/auth/forgot-password" className="text-[#D63B61] dark:text-[#FFB3C7] hover:underline">
            Forgot password?
          </Link>
        </div>

        {error && <p className="text-xs text-[#DC2626] dark:text-[#EF4444]">{error}</p>}

        <button
          type="submit"
          disabled={loading || (health.status !== 'ok' && health.status !== 'degraded')}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#EA4B71] hover:bg-[#D63B61] text-white text-sm font-semibold transition-colors disabled:opacity-50"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{health.status === 'ok' || health.status === 'degraded' ? 'Sign In' : 'Backend Required to Sign In'}</span>
        </button>

        <p className="text-xs text-center text-[var(--fc-text-muted)] pt-2">
          Need an account?{' '}
          <Link to="/auth/sign-up" className="text-[#D63B61] dark:text-[#FFB3C7] hover:underline">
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
            className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#EA4B71]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--fc-text)] mb-1.5">Workspace Name</label>
          <input
            type="text"
            value={workspaceName}
            onChange={(e) => setWorkspaceName(e.target.value)}
            placeholder="Personal Automations"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#EA4B71]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--fc-text)] mb-1.5">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#EA4B71]"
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
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#EA4B71]"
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
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#EA4B71] hover:bg-[#D63B61] text-white text-sm font-semibold transition-colors disabled:opacity-50"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{health.status === 'ok' || health.status === 'degraded' ? 'Create Account' : 'Backend Required to Sign Up'}</span>
        </button>
        <p className="text-xs text-center text-[var(--fc-text-muted)] pt-2">
          Already registered?{' '}
          <Link to="/auth/sign-in" className="text-[#D63B61] dark:text-[#FFB3C7] hover:underline">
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
          className="w-full py-2.5 rounded-lg bg-[#EA4B71] text-white text-sm font-semibold disabled:opacity-50"
        >
          Send Reset Link
        </button>
        <p className="text-xs text-center text-[var(--fc-text-muted)]">
          <Link to="/auth/sign-in" className="text-[#D63B61] dark:text-[#FFB3C7] hover:underline">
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
        <button type="submit" disabled={health.status !== 'ok' && health.status !== 'degraded'} className="w-full py-2.5 rounded-lg bg-[#EA4B71] text-white text-sm font-semibold disabled:opacity-50">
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
      <button type="button" onClick={handleVerify} disabled={health.status !== 'ok' && health.status !== 'degraded'} className="w-full py-2.5 rounded-lg bg-[#EA4B71] text-white text-sm font-semibold disabled:opacity-50">
        Verify Email Address
      </button>
    </AuthShell>
  );
}
