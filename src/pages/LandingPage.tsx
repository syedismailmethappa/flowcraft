import { motion } from 'framer-motion';
import {
  ArrowRight,
  ChevronDown,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  Terminal,
  Webhook,
  Workflow,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { HeroWorkflowDemo } from '../components/HeroWorkflowDemo';
import { BUILTIN_TEMPLATES } from '../data/templates';
import { useAppStore } from '../stores/appStore';

const FAQS = [
  {
    q: 'Does FlowCraft AI require paid services for local testing?',
    a: 'No. Local testing uses SQLite by default, synchronous execution without Redis, Django console email backend, and optional Docker Compose for PostgreSQL, Redis, Celery worker, and Celery Beat.',
  },
  {
    q: 'How does preview mode differ from backend-connected mode?',
    a: 'When the Django backend is unreachable, the frontend clearly displays Preview Mode, lets you inspect templates and draft graphs in local storage, and disables live execution so results are never faked.',
  },
  {
    q: 'How are API keys and OAuth credentials protected?',
    a: 'Secrets are encrypted on the Django backend with Fernet authenticated encryption using FIELD_ENCRYPTION_KEY. Decrypted secrets are never sent to the browser or written into exported workflow JSON.',
  },
  {
    q: 'Does FlowCraft AI support arbitrary Python or JavaScript code execution?',
    a: 'No. To protect local and hosted environments, FlowCraft uses a restricted expression parser ({{input.field}}, {{nodes.id.output.text}}) with zero eval() execution.',
  },
  {
    q: 'How do webhooks and scheduled triggers work locally?',
    a: 'Webhooks expose POST /api/v1/webhooks/{public_webhook_id}/ for direct curl or PowerShell requests. Scheduled workflows use Celery Beat with Asia/Kolkata as the default timezone.',
  },
];

export function LandingPage() {
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen surface-base flex flex-col">
      {/* Top Bar — 3-Zone Contract */}
      <header className="sticky top-0 z-40 h-16 border-b border-[var(--fc-border)] bg-[var(--fc-bg)]/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <Link to="/" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <BrandMark className="w-6 h-6" />
            <span className="text-base font-semibold tracking-tight text-[var(--fc-text)]">
              FlowCraft AI
            </span>
          </Link>

          <nav className="hidden lg:flex items-center gap-7 text-sm text-[var(--fc-text-muted)]">
            <a href="#features" className="hover:text-[var(--fc-text)] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#integrations" className="hover:text-[var(--fc-text)] transition-colors whitespace-nowrap shrink-0">
              Integrations
            </a>
            <a href="#templates" className="hover:text-[var(--fc-text)] transition-colors whitespace-nowrap shrink-0">
              Templates
            </a>
            <a href="#how-it-works" className="hover:text-[var(--fc-text)] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <Link to="/app/docs" className="hover:text-[var(--fc-text)] transition-colors whitespace-nowrap shrink-0">
              Documentation
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] transition-colors"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              to="/auth/sign-in"
              className="hidden sm:inline-flex px-3 py-2 text-sm text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>
            <Link
              to="/app"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-[var(--fc-border)]">
          <div className="absolute inset-0 pointer-events-none">
            <img
              src="/src/assets/images/hero_obsidian_grid_1798046600664.jpg"
              alt="Subtle geometric dark architectural surface"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-0 dark:opacity-55 transition-opacity"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--fc-bg)]/60 to-[var(--fc-bg)]" />
          </div>

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-20 lg:pt-24 lg:pb-24">
            <div className="max-w-3xl">
              <p className="text-sm font-medium text-[#7C3AED] dark:text-[#A78BFA] mb-4">
                Connect anything. Automate everything.
              </p>
              <h1
                className="font-bold tracking-tight text-[var(--fc-text)] leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4.4vw, 3.85rem)', textWrap: 'balance' }}
              >
                Build powerful automations without writing code.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[var(--fc-text-muted)] max-w-2xl leading-relaxed">
                Connect your favorite tools, create intelligent workflows and automate repetitive tasks with a powerful visual AI automation platform.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link
                  to="/app/workflows/new"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Start Building</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/app/templates"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-[var(--fc-border-strong)] bg-[var(--fc-card)] hover:bg-[var(--fc-elevated)] text-[var(--fc-text)] text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Explore Templates</span>
                </Link>
              </div>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="mt-14"
            >
              <HeroWorkflowDemo />
            </motion.div>
          </div>
        </section>

        {/* Capabilities Bento */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 lg:py-24">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fc-text)]">
              Engineered for reliable automation
            </h2>
            <p className="mt-3 text-base text-[var(--fc-text-muted)] leading-relaxed">
              Visual workflow editing backed by a typed Python DAG engine, strict workspace isolation, and encrypted credential storage.
            </p>
          </div>

          <div className="mt-12 grid md:grid-cols-3 gap-5">
            <div className="md:col-span-2 surface-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <Workflow className="w-5 h-5 text-[#8B5CF6] mb-4" />
                <h3 className="text-lg font-semibold text-[var(--fc-text)]">
                  01. Visual DAG Execution Engine
                </h3>
                <p className="mt-2 text-sm text-[var(--fc-text-muted)] max-w-xl leading-relaxed">
                  Topological sorting detects cycles before a run begins. Execute branches conditionally, resolve merge dependencies, retry flaky steps safely, and cancel in-flight runs cleanly between nodes.
                </p>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--fc-text-muted)] font-mono-tabular">
                <span>Sync SQLite mode</span>
                <span aria-hidden="true">·</span>
                <span>Celery + Redis async</span>
                <span aria-hidden="true">·</span>
                <span>Django Channels updates</span>
              </div>
            </div>

            <div className="surface-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-5">
              <div>
                <ShieldCheck className="w-5 h-5 text-[#22D3EE] mb-4" />
                <h3 className="text-lg font-semibold text-[var(--fc-text)]">
                  02. Safe Expressions
                </h3>
                <p className="mt-2 text-sm text-[var(--fc-text-muted)] leading-relaxed">
                  Bind outputs with restricted expressions like <span className="font-mono-tabular text-[var(--fc-text)]">{'{{nodes.gemini.output.text}}'}</span>. Zero arbitrary eval execution.
                </p>
              </div>
            </div>

            <div className="surface-card rounded-2xl p-6 sm:p-8">
              <KeyRound className="w-5 h-5 text-[#3B82F6] mb-4" />
              <h3 className="text-lg font-semibold text-[var(--fc-text)]">
                03. Encrypted Credentials Vault
              </h3>
              <p className="mt-2 text-sm text-[var(--fc-text-muted)] leading-relaxed">
                API keys and OAuth tokens are encrypted at rest with Fernet. Exports strip secrets automatically and logs redact sensitive fields.
              </p>
            </div>

            <div className="md:col-span-2 surface-card rounded-2xl p-6 sm:p-8">
              <Lock className="w-5 h-5 text-[#22C55E] mb-4" />
              <h3 className="text-lg font-semibold text-[var(--fc-text)]">
                04. Hardened HTTP & Webhook Security
              </h3>
              <p className="mt-2 text-sm text-[var(--fc-text-muted)] max-w-xl leading-relaxed">
                Outbound HTTP nodes validate DNS resolution and block loopback, private, and cloud metadata ranges by default. Inbound webhooks verify HMAC signatures and prevent duplicate replay events.
              </p>
            </div>
          </div>
        </section>

        {/* AI Capabilities Spotlight */}
        <section className="border-y border-[var(--fc-border)] bg-[var(--fc-sidebar)]/50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20 lg:py-24 grid lg:grid-cols-2 gap-12 items-stretch">
            <div className="flex flex-col justify-center">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fc-text)]">
                AI workflows grounded in real APIs
              </h2>
              <p className="mt-4 text-base text-[var(--fc-text-muted)] leading-relaxed">
                Integrate Google Gemini directly on the Django backend using the official Google Gen AI Python SDK. Configure system instructions, model selection, structured JSON schemas, and token bounds per node.
              </p>
              <dl className="mt-8 space-y-4 border-t border-[var(--fc-border)] pt-6 text-sm">
                <div>
                  <dt className="font-semibold text-[var(--fc-text)]">7 Dedicated AI Nodes</dt>
                  <dd className="text-[var(--fc-text-muted)] mt-0.5">
                    Gemini AI, Summarizer, Classifier, Text Generator, Information Extractor, Sentiment Analysis, and Structured JSON Generator.
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[var(--fc-text)]">Explicit Error Propagation</dt>
                  <dd className="text-[var(--fc-text-muted)] mt-0.5">
                    Invalid keys, rate limits, quota errors, safety blocks, and timeouts surface directly in the execution timeline.
                  </dd>
                </div>
              </dl>
            </div>

            <div className="relative rounded-2xl overflow-hidden border border-[var(--fc-border)] bg-[#08090F] min-h-[280px]">
              <img
                src="/src/assets/images/ai_engine_render_1798046601121.jpg"
                alt="Isometric smoked glass modular automation nodes connected by optical blue and violet filaments"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </section>

        {/* Supported Integrations */}
        <section id="integrations" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 lg:py-24">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fc-text)]">
              Core integrations, zero vendor lock-in
            </h2>
            <p className="mt-3 text-base text-[var(--fc-text-muted)]">
              Every integration connects straight from your self-hosted Django server.
            </p>
          </div>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { icon: Layers, title: 'Google Gemini API', desc: 'Text generation, extraction, classification, and JSON schemas via google-genai.' },
              { icon: Mail, title: 'Gmail API (OAuth2)', desc: 'Send dynamic plain-text or HTML emails with automatic token refresh and console fallback.' },
              { icon: Globe, title: 'Generic REST API', desc: 'GET, POST, PUT, PATCH, and DELETE with headers, auth credentials, and SSRF protection.' },
              { icon: Webhook, title: 'Inbound Webhooks', desc: 'Unique endpoint URLs per workflow with secret verification and curl/PowerShell snippets.' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="surface-card rounded-2xl p-6">
                  <Icon className="w-5 h-5 text-[#8B5CF6] mb-4" />
                  <h3 className="text-base font-semibold text-[var(--fc-text)]">{item.title}</h3>
                  <p className="mt-2 text-sm text-[var(--fc-text-muted)] leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="border-t border-[var(--fc-border)] bg-[var(--fc-sidebar)]/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20 lg:py-24">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fc-text)]">
              How it works
            </h2>
            <div className="mt-10 grid md:grid-cols-3 gap-8">
              {[
                { step: '01. Design', title: 'Drag & connect nodes', desc: 'Place triggers, AI steps, conditionals, data transforms, and HTTP calls on an infinite React Flow canvas.' },
                { step: '02. Configure', title: 'Bind safe expressions', desc: 'Map upstream outputs with {{nodes.id.output.field}} and attach encrypted credentials from your vault.' },
                { step: '03. Execute', title: 'Run & inspect logs', desc: 'Trigger manually, by webhook, or via Celery Beat schedule. Inspect node-level inputs, outputs, and timing.' },
              ].map((s) => (
                <div key={s.step} className="border-t border-[var(--fc-border-strong)] pt-5">
                  <p className="font-mono-tabular text-xs text-[#7C3AED] dark:text-[#A78BFA]">{s.step}</p>
                  <h3 className="mt-2 text-lg font-semibold text-[var(--fc-text)]">{s.title}</h3>
                  <p className="mt-2 text-sm text-[var(--fc-text-muted)] leading-relaxed">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Template Gallery */}
        <section id="templates" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 lg:py-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fc-text)]">
                Built-in workflow templates
              </h2>
              <p className="mt-2 text-base text-[var(--fc-text-muted)]">
                12 free, valid DAG blueprints ready to inspect and copy into your workspace.
              </p>
            </div>
            <Link
              to="/app/templates"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Browse all 12 templates</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {BUILTIN_TEMPLATES.slice(0, 6).map((tpl) => (
              <Link
                key={tpl.id}
                to={`/app/templates?preview=${tpl.slug}`}
                className="surface-card rounded-2xl p-6 hover:border-[#8B5CF6]/45 transition-colors flex flex-col justify-between gap-4"
              >
                <div>
                  <p className="text-xs text-[var(--fc-text-muted)]">
                    {tpl.category} · {tpl.nodes.length} nodes · {tpl.difficulty}
                  </p>
                  <h3 className="mt-2 text-base font-semibold text-[var(--fc-text)]">{tpl.name}</h3>
                  <p className="mt-2 text-sm text-[var(--fc-text-muted)] leading-relaxed">
                    {tpl.description}
                  </p>
                </div>
                <p className="text-xs text-[var(--fc-text-subtle)]">
                  {tpl.required_credentials.length === 0
                    ? 'No external credentials required'
                    : `Requires: ${tpl.required_credentials.join(', ')}`}
                </p>
              </Link>
            ))}
          </div>
        </section>

        {/* Developer Features */}
        <section className="border-y border-[var(--fc-border)] bg-[var(--fc-sidebar)]/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20 lg:py-24 grid lg:grid-cols-2 gap-12 items-start">
            <div>
              <Terminal className="w-5 h-5 text-[#22D3EE] mb-4" />
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fc-text)]">
                Built for local-first developer control
              </h2>
              <p className="mt-3 text-base text-[var(--fc-text-muted)] leading-relaxed">
                Run the full stack on Windows 11 with zero cloud billing. Start with SQLite and synchronous execution, then scale to PostgreSQL, Redis, Celery worker, and Celery Beat via Docker Compose.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  to="/app/docs"
                  className="px-4 py-2 rounded-lg border border-[var(--fc-border-strong)] bg-[var(--fc-card)] text-sm font-medium text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] transition-colors"
                >
                  Read Setup Guide
                </Link>
              </div>
            </div>
            <div className="surface-card rounded-2xl p-5 font-mono-tabular text-xs leading-relaxed text-[var(--fc-text-muted)] overflow-x-auto">
              <p className="text-[var(--fc-text-subtle)] mb-2">Windows 11 PowerShell — Django backend</p>
              <pre>{`cd backend
python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_templates
python manage.py runserver`}</pre>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="max-w-4xl mx-auto px-4 sm:px-6 py-20 lg:py-24">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fc-text)]">
            Frequently asked questions
          </h2>
          <div className="mt-8 divide-y divide-[var(--fc-border)] border-y border-[var(--fc-border)]">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left"
                  >
                    <span className="text-sm sm:text-base font-medium text-[var(--fc-text)]">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--fc-text-muted)] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 text-sm text-[var(--fc-text-muted)] leading-relaxed max-w-2xl">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Final CTA */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-20">
          <div className="surface-card rounded-2xl p-8 sm:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 gradient-border-subtle">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fc-text)]">
                Ready to design your first workflow?
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[var(--fc-text-muted)]">
                Open the visual editor, load a template, or connect your local Django engine.
              </p>
            </div>
            <Link
              to="/app/workflows/new"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <span>Open Workflow Editor</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[var(--fc-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-[var(--fc-text-muted)]">
          <div className="flex items-center gap-2.5">
            <BrandMark className="w-5 h-5" />
            <span className="font-semibold text-[var(--fc-text)]">FlowCraft AI</span>
            <span aria-hidden="true">·</span>
            <span>Connect anything. Automate everything.</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/app" className="hover:text-[var(--fc-text)] transition-colors">Dashboard</Link>
            <Link to="/app/templates" className="hover:text-[var(--fc-text)] transition-colors">Templates</Link>
            <Link to="/app/docs" className="hover:text-[var(--fc-text)] transition-colors">Documentation</Link>
            <Link to="/auth/sign-in" className="hover:text-[var(--fc-text)] transition-colors">Sign In</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
