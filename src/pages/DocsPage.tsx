import { DashboardLayout } from '../layouts/DashboardLayout';

export function DocsPage() {
  return (
    <DashboardLayout title="Documentation">
      <div className="max-w-4xl mx-auto space-y-8 text-sm">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[var(--fc-text)]">FlowCraft AI Setup & Reference</h2>
          <p className="text-[var(--fc-text-muted)] mt-2 leading-relaxed">
            FlowCraft AI pairs a React Flow visual editor with a full Django 5.2 LTS backend in the <span className="font-mono-tabular text-[var(--fc-text)]">backend/</span> directory. Because this browser preview runs only the Vite frontend, follow the steps below to run the real Python execution engine locally for free.
          </p>
        </div>

        <section className="surface-card rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[var(--fc-text)]">1. Windows 11 PowerShell Setup (Zero Paid Services)</h3>
          <pre className="p-4 rounded-xl bg-[var(--fc-bg)] border border-[var(--fc-border)] font-mono-tabular text-xs leading-relaxed overflow-x-auto text-[var(--fc-text-muted)]">{`# Backend (SQLite + synchronous execution mode — no Redis needed first)
cd backend
python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env

# Generate Django secret & Fernet encryption key
python -c "import secrets; print(secrets.token_urlsafe(50))"
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

python manage.py migrate
python manage.py seed_templates
python manage.py createsuperuser
python manage.py runserver`}</pre>
          <p className="text-xs text-[var(--fc-text-muted)]">
            Interactive OpenAPI docs become available at <span className="font-mono-tabular text-[var(--fc-text)]">http://127.0.0.1:8000/api/docs/</span> and health check at <span className="font-mono-tabular text-[var(--fc-text)]">http://127.0.0.1:8000/api/health/</span>.
          </p>
        </section>

        <section className="surface-card rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[var(--fc-text)]">2. Docker Compose (PostgreSQL + Redis + Celery + Beat)</h3>
          <pre className="p-4 rounded-xl bg-[var(--fc-bg)] border border-[var(--fc-border)] font-mono-tabular text-xs leading-relaxed overflow-x-auto text-[var(--fc-text-muted)]">{`docker compose up --build`}</pre>
        </section>

        <section className="surface-card rounded-2xl p-6 space-y-3">
          <h3 className="text-base font-semibold text-[var(--fc-text)]">3. Expression Syntax</h3>
          <p className="text-xs text-[var(--fc-text-muted)]">
            FlowCraft AI uses a restricted AST-free lookup parser with zero eval execution. Supported roots:
          </p>
          <ul className="font-mono-tabular text-xs text-[var(--fc-text)] space-y-1.5 list-disc list-inside">
            <li>{'{{input.email}}'}</li>
            <li>{'{{nodes.webhook.output.name}}'}</li>
            <li>{'{{nodes.gemini.output.text}}'}</li>
            <li>{'{{workflow.id}}'}</li>
            <li>{'{{execution.id}}'}</li>
          </ul>
        </section>

        <section className="surface-card rounded-2xl p-6 space-y-3">
          <h3 className="text-base font-semibold text-[var(--fc-text)]">4. Mandatory Verification Workflows</h3>
          <ol className="text-xs text-[var(--fc-text-muted)] space-y-2 list-decimal list-inside leading-relaxed">
            <li>Basic data processing: Manual Trigger → Set Fields → JSON Transform → Log Output (no API key).</li>
            <li>Conditional branch: Manual Trigger → Set Fields → If/Else → Log Output (verify true/false branches).</li>
            <li>Webhook flow: Webhook Trigger → JSON Parser → Save Record → Log Output (test via PowerShell POST).</li>
            <li>AI flow: Manual Trigger → Gemini AI → Log Output (requires GEMINI_API_KEY or credential).</li>
            <li>Console email: Manual Trigger → Set Fields → Email Notification (no Gmail OAuth required).</li>
            <li>Gmail OAuth2: Manual Trigger → Gemini AI → Gmail Send Email (requires valid OAuth credentials).</li>
            <li>Scheduled flow: Schedule Trigger → Set Fields → Log Output (requires Celery Beat running).</li>
          </ol>
        </section>
      </div>
    </DashboardLayout>
  );
}
