import { motion } from 'framer-motion';
import {
  BrainCircuit,
  Database,
  GitBranch,
  Mail,
  Pause,
  Play,
  Webhook,
} from 'lucide-react';
import { useEffect, useState } from 'react';

interface DemoNode {
  id: string;
  title: string;
  subtitle: string;
  color: string;
  icon: typeof Webhook;
  schemaSummary: string;
  sampleContract: string;
}

const DEMO_NODES: DemoNode[] = [
  {
    id: 'webhook',
    title: 'Webhook',
    subtitle: 'HTTP POST trigger',
    color: '#22D3EE',
    icon: Webhook,
    schemaSummary: 'Validates JSON payload, optional HMAC signature, and idempotency key.',
    sampleContract: `{
  "event": "ticket.created",
  "email": "sender@example.local",
  "message": "Unable to export workflow JSON"
}`,
  },
  {
    id: 'gemini',
    title: 'Gemini AI',
    subtitle: 'Classify & draft',
    color: '#8B5CF6',
    icon: BrainCircuit,
    schemaSummary: 'Runs server-side via google-genai SDK using encrypted backend credentials.',
    sampleContract: `{
  "category": "technical",
  "priority": "high",
  "draft": "Check the workflow export menu..."
}`,
  },
  {
    id: 'condition',
    title: 'Condition',
    subtitle: 'If priority == high',
    color: '#F59E0B',
    icon: GitBranch,
    schemaSummary: 'Safe comparison without eval(). Unselected branches are skipped cleanly.',
    sampleContract: `{
  "branch": "true",
  "evaluated": "{{nodes.gemini.output.priority}} == high"
}`,
  },
  {
    id: 'database',
    title: 'Database',
    subtitle: 'Save Record',
    color: '#3B82F6',
    icon: Database,
    schemaSummary: 'Persists JSON into a workspace-isolated DataCollection table.',
    sampleContract: `{
  "collection": "support_tickets",
  "scoped_to": "active_workspace"
}`,
  },
  {
    id: 'gmail',
    title: 'Gmail',
    subtitle: 'OAuth2 Send Email',
    color: '#EC4899',
    icon: Mail,
    schemaSummary: 'Dispatches via Gmail API OAuth2 or local Django console backend.',
    sampleContract: `{
  "to": "{{nodes.webhook.output.email}}",
  "subject": "Re: Ticket received",
  "format": "plain"
}`,
  },
];

export function HeroWorkflowDemo() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [autoAdvance, setAutoAdvance] = useState(true);

  useEffect(() => {
    if (!autoAdvance) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % DEMO_NODES.length);
    }, 2200);
    return () => window.clearInterval(id);
  }, [autoAdvance]);

  const activeNode = DEMO_NODES[activeIndex];

  return (
    <div className="rounded-2xl surface-card overflow-hidden shadow-2xl gradient-border-subtle">
      {/* Top window strip */}
      <div className="px-5 py-3 border-b border-[var(--fc-border)] flex items-center justify-between gap-4 bg-[var(--fc-sidebar)]/80">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-medium text-[var(--fc-text)] truncate">
            Support Intake Pipeline
          </span>
          <span className="text-[var(--fc-text-subtle)] text-xs hidden sm:inline">·</span>
          <span className="text-xs text-[var(--fc-text-muted)] hidden sm:inline">
            Interactive architecture preview
          </span>
        </div>
        <button
          type="button"
          onClick={() => setAutoAdvance((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] px-2.5 py-1 rounded-md border border-[var(--fc-border)] transition-colors whitespace-nowrap shrink-0"
        >
          {autoAdvance ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span>{autoAdvance ? 'Pause' : 'Play'}</span>
        </button>
      </div>

      {/* Dot-grid canvas */}
      <div
        className="relative px-5 py-8 sm:px-8 sm:py-10 overflow-x-auto"
        style={{
          backgroundImage: 'radial-gradient(var(--fc-dot-grid) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        <div className="flex items-center justify-between gap-2 min-w-[680px]">
          {DEMO_NODES.map((node, idx) => {
            const Icon = node.icon;
            const isActive = idx === activeIndex;
            const isPast = idx < activeIndex;

            return (
              <div key={node.id} className="flex items-center flex-1 last:flex-none">
                <button
                  type="button"
                  onClick={() => {
                    setActiveIndex(idx);
                    setAutoAdvance(false);
                  }}
                  className={`relative w-[132px] text-left p-3.5 rounded-xl border transition-all duration-200 ${
                    isActive
                      ? 'bg-[var(--fc-elevated)] shadow-lg scale-[1.03]'
                      : 'bg-[var(--fc-card)] hover:bg-[var(--fc-elevated)]/70'
                  }`}
                  style={{
                    borderColor: isActive ? node.color : 'var(--fc-border)',
                  }}
                >
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center mb-2.5"
                    style={{ backgroundColor: `${node.color}20`, color: node.color }}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <p className="text-xs font-semibold text-[var(--fc-text)] leading-tight">
                    {node.title}
                  </p>
                  <p className="text-[11px] text-[var(--fc-text-muted)] mt-0.5 truncate">
                    {node.subtitle}
                  </p>
                  {isActive && (
                    <motion.div
                      layoutId="heroActiveOutline"
                      className="absolute inset-0 rounded-xl pointer-events-none"
                      style={{ boxShadow: `0 0 0 1px ${node.color}55` }}
                      transition={{ duration: 0.2 }}
                    />
                  )}
                </button>

                {idx < DEMO_NODES.length - 1 && (
                  <div className="relative flex-1 h-[2px] mx-1.5 bg-[var(--fc-border-strong)] overflow-hidden rounded-full min-w-[24px]">
                    <div
                      className="absolute inset-y-0 left-0 rounded-full transition-all duration-300"
                      style={{
                        width: isPast ? '100%' : isActive ? '60%' : '0%',
                        background: `linear-gradient(90deg, ${node.color}, ${DEMO_NODES[idx + 1].color})`,
                      }}
                    />
                    {isActive && (
                      <motion.div
                        className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: DEMO_NODES[idx + 1].color }}
                        initial={{ left: '-10%', opacity: 0 }}
                        animate={{ left: '105%', opacity: [0, 1, 1, 0] }}
                        transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected node contract inspector */}
      <div className="px-5 py-4 sm:px-6 border-t border-[var(--fc-border)] bg-[var(--fc-sidebar)]/60 grid md:grid-cols-2 gap-4 items-center">
        <div>
          <p className="text-xs font-semibold text-[var(--fc-text)]">
            {activeNode.title} · {activeNode.subtitle}
          </p>
          <p className="text-xs text-[var(--fc-text-muted)] mt-1 leading-relaxed">
            {activeNode.schemaSummary}
          </p>
        </div>
        <pre className="font-mono-tabular text-[11px] leading-relaxed p-3 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border)] text-[var(--fc-text-muted)] overflow-x-auto">
          {activeNode.sampleContract}
        </pre>
      </div>
    </div>
  );
}
