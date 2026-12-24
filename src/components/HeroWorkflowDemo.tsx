import { motion } from 'framer-motion';
import {
  Bell,
  BrainCircuit,
  Check,
  ChevronRight,
  Clock,
  Database,
  GitBranch,
  Globe,
  HelpCircle,
  Mail,
  Plus,
  Redo2,
  RefreshCw,
  Search,
  Sparkles,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { BrandMark } from './BrandMark';

interface ShowcaseNode {
  id: string;
  category: 'trigger' | 'step' | 'action' | 'ai' | 'logic';
  tag: string;
  title: string;
  subtitle: string;
  statusLine: string;
  statusColor: string;
  color: string;
  glow: string;
  border: string;
  bgTint: string;
  icon: typeof Zap;
  x: number;
  y: number;
  w: number;
  h: number;
  prompt: string;
  tokens: string;
  duration: string;
  output: string;
}

const SHOWCASE_NODES: ShowcaseNode[] = [
  {
    id: 'trigger',
    category: 'trigger',
    tag: 'TRIGGER',
    title: 'New Customer Order',
    subtitle: 'Webhook intake',
    statusLine: 'webhook',
    statusColor: '#F5A623',
    color: '#F5A623',
    glow: '0 0 28px -4px rgba(245, 166, 35, 0.44), inset 0 0 18px -8px rgba(245, 166, 35, 0.28)',
    border: 'rgba(245, 166, 35, 0.72)',
    bgTint: 'rgba(245, 166, 35, 0.09)',
    icon: Zap,
    x: 112,
    y: 162,
    w: 166,
    h: 82,
    prompt: 'POST /api/v1/webhooks/wh_orders/\nHMAC-SHA256 verified payload.',
    tokens: '—',
    duration: '0.1s',
    output: '{\n  "order_id": "ORD-4821",\n  "total": 420.00,\n  "priority": "high"\n}',
  },
  {
    id: 'fetch',
    category: 'step',
    tag: 'STEP',
    title: 'Fetch Order Data',
    subtitle: 'Input: database',
    statusLine: 'Status: PostgreSQL',
    statusColor: '#FFB3C7',
    color: '#FFB3C7',
    glow: '0 0 28px -4px rgba(255, 179, 199, 0.36), inset 0 0 18px -8px rgba(255, 179, 199, 0.22)',
    border: 'rgba(255, 179, 199, 0.65)',
    bgTint: 'rgba(255, 179, 199, 0.08)',
    icon: Database,
    x: 318,
    y: 162,
    w: 164,
    h: 82,
    prompt: 'Query workspace collection "orders"\nwhere order_id == {{input.order_id}}.',
    tokens: '—',
    duration: '0.2s',
    output: '{\n  "customer": "Maya Patel",\n  "tier": "enterprise",\n  "items": 3\n}',
  },
  {
    id: 'inventory',
    category: 'action',
    tag: 'ACTION',
    title: 'Check Inventory',
    subtitle: 'Input: REST API',
    statusLine: 'Status: Successful',
    statusColor: '#34D399',
    color: '#10B981',
    glow: '0 0 28px -4px rgba(16, 185, 129, 0.40), inset 0 0 18px -8px rgba(16, 185, 129, 0.24)',
    border: 'rgba(16, 185, 129, 0.65)',
    bgTint: 'rgba(16, 185, 129, 0.08)',
    icon: Globe,
    x: 522,
    y: 42,
    w: 164,
    h: 82,
    prompt: 'GET https://api.warehouse.local/stock\nSSRF guard & timeout active.',
    tokens: '—',
    duration: '0.4s',
    output: '{\n  "in_stock": true,\n  "warehouse": "blr-01"\n}',
  },
  {
    id: 'gemini_parse',
    category: 'ai',
    tag: 'GEMINI AI',
    title: 'Parse Support Intent',
    subtitle: 'gemini-3.5-flash-lite',
    statusLine: 'text generation',
    statusColor: '#FFB3C7',
    color: '#EA4B71',
    glow: '0 0 34px -3px rgba(234, 75, 113, 0.56), inset 0 0 20px -6px rgba(234, 75, 113, 0.34)',
    border: 'rgba(234, 75, 113, 0.85)',
    bgTint: 'rgba(234, 75, 113, 0.12)',
    icon: BrainCircuit,
    x: 522,
    y: 162,
    w: 164,
    h: 82,
    prompt: 'Classify the customer order message and extract urgency, intent, and summary.',
    tokens: '100',
    duration: '1.2s',
    output: 'Your structured intent JSON is ready for conditional routing and reply drafting.',
  },
  {
    id: 'update_inv',
    category: 'step',
    tag: 'STEP',
    title: 'Update Inventory',
    subtitle: 'Input: API',
    statusLine: 'Status: Successful',
    statusColor: '#34D399',
    color: '#10B981',
    glow: '0 0 28px -4px rgba(16, 185, 129, 0.40), inset 0 0 18px -8px rgba(16, 185, 129, 0.24)',
    border: 'rgba(16, 185, 129, 0.65)',
    bgTint: 'rgba(16, 185, 129, 0.08)',
    icon: RefreshCw,
    x: 726,
    y: 42,
    w: 158,
    h: 82,
    prompt: 'PATCH stock ledger atomically with reserved item quantities.',
    tokens: '—',
    duration: '0.3s',
    output: '{\n  "updated": true,\n  "remaining": 48\n}',
  },
  {
    id: 'fulfilled',
    category: 'action',
    tag: 'ACTION',
    title: 'Mark Fulfilled',
    subtitle: 'Input: ERP',
    statusLine: 'Status: Successful',
    statusColor: '#34D399',
    color: '#10B981',
    glow: '0 0 28px -4px rgba(16, 185, 129, 0.40), inset 0 0 18px -8px rgba(16, 185, 129, 0.24)',
    border: 'rgba(16, 185, 129, 0.65)',
    bgTint: 'rgba(16, 185, 129, 0.08)',
    icon: Check,
    x: 726,
    y: 162,
    w: 158,
    h: 82,
    prompt: 'Mark order status as fulfilled and append execution audit log.',
    tokens: '—',
    duration: '0.2s',
    output: '{\n  "status": "fulfilled"\n}',
  },
  {
    id: 'condition',
    category: 'logic',
    tag: 'CONDITIONAL',
    title: 'High Value?',
    subtitle: 'logic node',
    statusLine: 'total >= 250',
    statusColor: '#FFB3C7',
    color: '#FFB3C7',
    glow: '0 0 28px -4px rgba(255, 179, 199, 0.36), inset 0 0 18px -8px rgba(255, 179, 199, 0.22)',
    border: 'rgba(255, 179, 199, 0.65)',
    bgTint: 'rgba(255, 179, 199, 0.08)',
    icon: GitBranch,
    x: 522,
    y: 282,
    w: 164,
    h: 72,
    prompt: 'Evaluate {{nodes.trigger.output.total}} >= 250 without eval().',
    tokens: '—',
    duration: '0.02s',
    output: '{\n  "branch": "yes",\n  "matched": true\n}',
  },
  {
    id: 'escalate',
    category: 'action',
    tag: 'ACTION',
    title: 'Escalate to VIP Team',
    subtitle: 'Slack & Queue',
    statusLine: 'Priority alert',
    statusColor: '#34D399',
    color: '#10B981',
    glow: '0 0 28px -4px rgba(16, 185, 129, 0.40), inset 0 0 18px -8px rgba(16, 185, 129, 0.24)',
    border: 'rgba(16, 185, 129, 0.65)',
    bgTint: 'rgba(16, 185, 129, 0.08)',
    icon: Zap,
    x: 348,
    y: 400,
    w: 164,
    h: 76,
    prompt: 'Route enterprise order summary to VIP support queue.',
    tokens: '—',
    duration: '0.3s',
    output: '{\n  "ticket": "VIP-904",\n  "assigned": true\n}',
  },
  {
    id: 'draft_reply',
    category: 'ai',
    tag: 'GEMINI AI',
    title: 'Draft Standard Reply',
    subtitle: 'text generation',
    statusLine: 'gemini-3.5-flash-lite',
    statusColor: '#FFB3C7',
    color: '#EA4B71',
    glow: '0 0 30px -3px rgba(234, 75, 113, 0.5), inset 0 0 18px -6px rgba(234, 75, 113, 0.3)',
    border: 'rgba(234, 75, 113, 0.78)',
    bgTint: 'rgba(234, 75, 113, 0.1)',
    icon: Sparkles,
    x: 544,
    y: 400,
    w: 164,
    h: 76,
    prompt: 'Draft a concise, helpful order confirmation reply using extracted intent.',
    tokens: '180',
    duration: '0.9s',
    output: 'Hi Maya, your order ORD-4821 has been verified and scheduled for dispatch.',
  },
  {
    id: 'send_email',
    category: 'action',
    tag: 'ACTION',
    title: 'Send Email',
    subtitle: 'Gmail OAuth2',
    statusLine: 'Status: Successful',
    statusColor: '#34D399',
    color: '#10B981',
    glow: '0 0 28px -4px rgba(16, 185, 129, 0.40), inset 0 0 18px -8px rgba(16, 185, 129, 0.24)',
    border: 'rgba(16, 185, 129, 0.65)',
    bgTint: 'rgba(16, 185, 129, 0.08)',
    icon: Mail,
    x: 544,
    y: 506,
    w: 164,
    h: 68,
    prompt: 'Send drafted email via encrypted Gmail OAuth2 credentials.',
    tokens: '—',
    duration: '0.5s',
    output: '{\n  "message_id": "18f92a3c",\n  "delivered": true\n}',
  },
];

const EDGES: Array<{ id: string; d: string; color: string }> = [
  { id: 'e1', d: 'M 278 203 L 318 203', color: '#FFB3C7' },
  { id: 'e2', d: 'M 482 203 L 522 203', color: '#EA4B71' },
  { id: 'e3', d: 'M 482 184 C 502 184, 502 83, 522 83', color: '#F5A623' },
  { id: 'e4', d: 'M 604 124 L 604 162', color: '#EA4B71' },
  { id: 'e5', d: 'M 686 196 C 706 196, 706 83, 726 83', color: '#FFB3C7' },
  { id: 'e6', d: 'M 805 124 L 805 162', color: '#34D399' },
  { id: 'e7', d: 'M 604 244 L 604 282', color: '#FFB3C7' },
  { id: 'e8', d: 'M 564 354 C 564 378, 430 370, 430 400', color: '#F5A623' },
  { id: 'e9', d: 'M 626 354 C 626 378, 626 378, 626 400', color: '#EA4B71' },
  { id: 'e10', d: 'M 626 476 L 626 506', color: '#EA4B71' },
];

const PALETTE_ITEMS = [
  { label: 'Triggers', icon: Zap, color: '#F5A623', bg: 'rgba(245, 166, 35, 0.16)' },
  { label: 'Actions', icon: ChevronRight, color: '#10B981', bg: 'rgba(16, 185, 129, 0.16)' },
  { label: 'Logic', icon: GitBranch, color: '#FFB3C7', bg: 'rgba(255, 179, 199, 0.16)' },
  { label: 'Gemini AI', icon: BrainCircuit, color: '#EA4B71', bg: 'rgba(234, 75, 113, 0.18)' },
  { label: 'Gmail', icon: Mail, color: '#34D399', bg: 'rgba(52, 211, 153, 0.16)' },
];

export function HeroWorkflowDemo() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<string>('gemini_parse');
  const [tilt, setTilt] = useState({ rx: 3.5, ry: -2.5, gx: 52, gy: 32, hovering: false });
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const listener = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  const handlePointerMove = (e: MouseEvent<HTMLDivElement>) => {
    if (reducedMotion || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 10,
      ry: (px - 0.5) * 12,
      gx: px * 100,
      gy: py * 100,
      hovering: true,
    });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 3.5, ry: -2.5, gx: 52, gy: 32, hovering: false });
  };

  const active = SHOWCASE_NODES.find((n) => n.id === selectedId) ?? SHOWCASE_NODES[3];
  const ActiveIcon = active.icon;

  return (
    <div
      ref={stageRef}
      onMouseMove={handlePointerMove}
      onMouseLeave={handlePointerLeave}
      className="fc-perspective-stage relative w-full max-w-[1160px] mx-auto select-none"
    >
      {/* Ambient soft 3D halo beneath the bezel */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-6 -bottom-10 top-6 rounded-[40px] blur-3xl opacity-70"
        style={{
          background:
            'radial-gradient(60% 55% at 22% 28%, rgba(234, 75, 113, 0.28), transparent 70%), radial-gradient(50% 55% at 62% 55%, rgba(245, 166, 35, 0.22), transparent 72%), radial-gradient(45% 45% at 80% 70%, rgba(255, 179, 199, 0.16), transparent 70%)',
        }}
      />

      {/* 3D Tilting Frosted Metallic Bezel */}
      <div
        className="fc-studio-bezel fc-preserve-3d relative rounded-[26px] sm:rounded-[32px] p-3 sm:p-6 md:p-8"
        style={{
          transform: reducedMotion
            ? undefined
            : `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transition: tilt.hovering
            ? 'transform 120ms cubic-bezier(0.22, 1, 0.36, 1)'
            : 'transform 650ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Cursor-tracking specular light sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[26px] sm:rounded-[32px] opacity-60 transition-opacity duration-300"
          style={{
            background: `radial-gradient(600px circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.12), transparent 55%)`,
          }}
        />

        {/* Inner Obsidian Application Window */}
        <div
          className="fc-studio-window relative rounded-[18px] sm:rounded-[22px] overflow-hidden border border-white/10"
          style={{ transform: reducedMotion ? undefined : 'translateZ(20px)' }}
        >
          {/* Window Header */}
          <div className="h-12 px-4 border-b border-white/[0.07] bg-[#12151C]/95 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-2 shrink-0">
                <BrandMark className="w-5 h-5" />
                <span className="text-xs sm:text-[13px] font-semibold text-white tracking-tight">
                  X8N AI
                </span>
              </div>
              <span className="hidden sm:inline text-white/20">|</span>
              <p className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-400 truncate">
                <span>Workflow:</span>
                <span className="text-slate-200 font-medium">Order Processing &amp; Support</span>
                <span className="text-emerald-400 font-medium">(Active)</span>
              </p>
            </div>
            <div className="flex items-center gap-2.5 text-slate-400 shrink-0">
              <Search className="w-3.5 h-3.5 hidden sm:block" />
              <div className="relative">
                <Bell className="w-3.5 h-3.5" />
                <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-rose-500" />
              </div>
              <div className="w-6 h-6 rounded-full bg-slate-700/80 border border-white/15 flex items-center justify-center text-[10px] font-semibold text-white">
                X8
              </div>
            </div>
          </div>

          {/* Main Workspace Grid */}
          <div className="relative flex min-h-[430px] lg:min-h-[540px] bg-[#0B0D12]">
            {/* Slim Left Icon Rail */}
            <div className="hidden sm:flex w-10 border-r border-white/[0.06] bg-[#0F1218] flex-col items-center justify-end gap-3.5 pb-4 text-slate-500 shrink-0">
              <Database className="w-3.5 h-3.5" />
              <RefreshCw className="w-3.5 h-3.5" />
              <Search className="w-3.5 h-3.5" />
              <HelpCircle className="w-3.5 h-3.5" />
            </div>

            {/* Center Luminous Architectural Canvas */}
            <div
              className="relative flex-1 overflow-x-auto overflow-y-hidden"
              style={{
                backgroundColor: '#0B0D12',
                backgroundImage:
                  'linear-gradient(to right, rgba(148, 163, 184, 0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.055) 1px, transparent 1px)',
                backgroundSize: '30px 30px',
              }}
            >
              {/* Inner fixed-aspect stage so SVG connectors & nodes always align sharply */}
              <div className="relative w-[910px] h-[590px] scale-[0.9] origin-top-left lg:scale-[0.86] xl:scale-[0.95] -mb-[58px]">
                {/* Floating + New Node Toolbar */}
                <div
                  className="absolute top-4 left-4 z-20 flex items-center gap-2"
                  style={{ transform: reducedMotion ? undefined : 'translateZ(36px)' }}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId('gemini_parse')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EA4B71] hover:bg-[#D63B61] text-white text-[11px] font-semibold shadow-[0_0_24px_-4px_rgba(234,75,113,0.7)] transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Node</span>
                  </button>
                  <div className="flex items-center rounded-lg border border-white/10 bg-[#151821]/90 overflow-hidden text-slate-400">
                    <span className="p-1.5 border-r border-white/10">
                      <Undo2 className="w-3 h-3" />
                    </span>
                    <span className="p-1.5">
                      <Redo2 className="w-3 h-3" />
                    </span>
                  </div>
                </div>

                {/* Floating Glass Category Menu (3D elevated layer) */}
                <div
                  className="hidden sm:block absolute top-[58px] left-4 z-20 w-[134px] rounded-xl p-1.5 border border-white/10 shadow-2xl"
                  style={{
                    background: 'rgba(20, 23, 31, 0.88)',
                    backdropFilter: 'blur(16px)',
                    boxShadow: '0 20px 50px -12px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.08)',
                    transform: reducedMotion ? undefined : 'translateZ(42px)',
                  }}
                >
                  {PALETTE_ITEMS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.label}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[11px] text-slate-200 hover:bg-white/[0.06] transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                            style={{ backgroundColor: item.bg, color: item.color }}
                          >
                            <Icon className="w-3 h-3" />
                          </span>
                          <span className="font-medium">{item.label}</span>
                        </div>
                        <ChevronRight className="w-3 h-3 text-slate-500" />
                      </div>
                    );
                  })}
                </div>

                {/* Glowing Curved SVG Connectors */}
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  viewBox="0 0 910 590"
                  fill="none"
                >
                  <defs>
                    <filter id="fcEdgeGlow" x="-30%" y="-30%" width="160%" height="160%">
                      <feGaussianBlur stdDeviation="3.2" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  {EDGES.map((edge, idx) => (
                    <g key={edge.id}>
                      <path
                        d={edge.d}
                        stroke={edge.color}
                        strokeWidth="2.2"
                        strokeOpacity="0.45"
                        strokeLinecap="round"
                        filter="url(#fcEdgeGlow)"
                      />
                      <path
                        d={edge.d}
                        stroke="#E0F2FE"
                        strokeWidth="1.2"
                        strokeOpacity="0.7"
                        strokeLinecap="round"
                        strokeDasharray="6 18"
                      >
                        {!reducedMotion && (
                          <animate
                            attributeName="stroke-dashoffset"
                            from="48"
                            to="0"
                            dur={`${1.6 + (idx % 3) * 0.35}s`}
                            repeatCount="indefinite"
                          />
                        )}
                      </path>
                    </g>
                  ))}
                </svg>

                {/* Yes / No Branch Labels */}
                <div
                  className="absolute z-10 px-2 py-0.5 rounded-full text-[9px] font-semibold text-slate-200 bg-[#1B1F2A] border border-white/15 shadow"
                  style={{ left: 468, top: 363 }}
                >
                  Yes
                </div>
                <div
                  className="absolute z-10 px-2 py-0.5 rounded-full text-[9px] font-semibold text-slate-200 bg-[#1B1F2A] border border-white/15 shadow"
                  style={{ left: 612, top: 363 }}
                >
                  No
                </div>

                {/* Luminous 3D Workflow Nodes */}
                {SHOWCASE_NODES.map((node) => {
                  const Icon = node.icon;
                  const isSelected = node.id === selectedId;
                  return (
                    <motion.button
                      key={node.id}
                      type="button"
                      onClick={() => setSelectedId(node.id)}
                      whileHover={reducedMotion ? undefined : { y: -2, scale: 1.02 }}
                      whileTap={reducedMotion ? undefined : { scale: 0.99 }}
                      className="absolute text-left rounded-[11px] p-2.5 transition-all duration-150 focus-visible:outline-none cursor-pointer"
                      style={{
                        left: node.x,
                        top: node.y,
                        width: node.w,
                        minHeight: node.h,
                        background: `linear-gradient(155deg, ${node.bgTint}, rgba(13, 16, 23, 0.94) 65%)`,
                        border: `1px solid ${isSelected ? '#E9D5FF' : node.border}`,
                        boxShadow: isSelected
                          ? `${node.glow}, 0 0 0 2px ${node.color}88`
                          : node.glow,
                        transform: reducedMotion ? undefined : 'translateZ(28px)',
                      }}
                    >
                      <div className="flex items-start gap-2">
                        <span
                          className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5"
                          style={{
                            backgroundColor: `${node.color}28`,
                            color: node.color,
                            boxShadow: `inset 0 0 0 1px ${node.color}55`,
                          }}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-[9px] font-bold tracking-wider uppercase leading-none"
                            style={{ color: `${node.color}` }}
                          >
                            {node.tag}
                          </p>
                          <p className="text-[11px] font-semibold text-white truncate mt-1 leading-tight">
                            {node.title}
                          </p>
                        </div>
                      </div>
                      <p className="text-[10px] text-slate-300/90 mt-2 truncate">{node.subtitle}</p>
                      <p
                        className="text-[9.5px] font-medium mt-0.5 truncate"
                        style={{ color: node.statusColor }}
                      >
                        {node.statusLine}
                      </p>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {/* Right Properties Inspector Panel */}
            <div className="hidden md:flex w-[228px] lg:w-[244px] border-l border-white/[0.08] bg-[#12151D]/95 flex-col shrink-0">
              <div className="h-11 px-3.5 border-b border-white/[0.07] flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-100">Properties</span>
                <X className="w-3.5 h-3.5 text-slate-500" />
              </div>

              <div className="p-3.5 space-y-4 text-[11px]">
                {/* Active Node Header Card */}
                <div
                  className="rounded-xl p-2.5 flex items-center gap-2.5 border"
                  style={{
                    background: `linear-gradient(135deg, ${active.color}22, rgba(18, 21, 29, 0.9))`,
                    borderColor: `${active.color}55`,
                  }}
                >
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${active.color}28`, color: active.color }}
                  >
                    <ActiveIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[9px] font-bold tracking-wider uppercase" style={{ color: active.color }}>
                      {active.tag}
                    </p>
                    <p className="text-xs font-semibold text-white truncate">{active.title}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="text-slate-400 font-medium">Parameters</span>
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-mono-tabular">
                    <Clock className="w-3 h-3" />
                    {active.duration}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[10.5px] text-slate-400 font-medium">Prompt</p>
                  <div className="rounded-lg bg-[#0A0C11] border border-white/[0.08] p-2.5 text-[10.5px] text-slate-300 leading-relaxed min-h-[56px]">
                    {active.prompt}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[10.5px] text-slate-400 font-medium">Tokens</p>
                  <div className="rounded-lg bg-[#0A0C11] border border-white/[0.08] px-2.5 py-1.5 font-mono-tabular text-slate-200">
                    {active.tokens}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[10.5px] text-slate-400 font-medium">Output</p>
                  <pre className="rounded-lg bg-[#0A0C11] border border-white/[0.08] p-2.5 font-mono-tabular text-[10px] text-slate-300 leading-relaxed whitespace-pre-wrap break-words max-h-[96px] overflow-hidden">
                    {active.output}
                  </pre>
                </div>

                <div className="pt-2 border-t border-white/[0.07] space-y-1.5">
                  <div className="flex items-center gap-2 text-emerald-400 font-medium text-[11px]">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span>status</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400 font-mono-tabular">
                    <Clock className="w-3 h-3" />
                    <span>{active.duration}</span>
                  </div>
                  <div className="h-1 rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: '78%', background: `linear-gradient(90deg, ${active.color}, #34D399)` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
