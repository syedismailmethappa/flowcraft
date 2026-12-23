import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  BookOpen,
  CalendarClock,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Moon,
  PlaySquare,
  Plug,
  Plus,
  Search,
  Settings,
  Sun,
  Webhook,
  Workflow,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BUILTIN_TEMPLATES } from '../data/templates';
import { useAppStore } from '../stores/appStore';

interface CommandItem {
  id: string;
  label: string;
  group: string;
  icon: typeof LayoutDashboard;
  action: () => void;
}

export function CommandPalette() {
  const open = useAppStore((s) => s.commandOpen);
  const setOpen = useAppStore((s) => s.setCommandOpen);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const theme = useAppStore((s) => s.theme);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const go = (path: string) => () => {
      setOpen(false);
      setQuery('');
      navigate(path);
    };
    return [
      { id: 'new-wf', label: 'Create new workflow', group: 'Actions', icon: Plus, action: go('/app/workflows/new') },
      {
        id: 'theme',
        label: `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`,
        group: 'Actions',
        icon: theme === 'dark' ? Sun : Moon,
        action: () => {
          toggleTheme();
          setOpen(false);
        },
      },
      { id: 'nav-overview', label: 'Overview', group: 'Navigation', icon: LayoutDashboard, action: go('/app') },
      { id: 'nav-workflows', label: 'Workflows', group: 'Navigation', icon: Workflow, action: go('/app/workflows') },
      { id: 'nav-templates', label: 'Templates', group: 'Navigation', icon: LayoutGrid, action: go('/app/templates') },
      { id: 'nav-executions', label: 'Executions', group: 'Navigation', icon: PlaySquare, action: go('/app/executions') },
      { id: 'nav-integrations', label: 'Integrations', group: 'Navigation', icon: Plug, action: go('/app/integrations') },
      { id: 'nav-credentials', label: 'Credentials', group: 'Navigation', icon: KeyRound, action: go('/app/credentials') },
      { id: 'nav-webhooks', label: 'Webhooks', group: 'Navigation', icon: Webhook, action: go('/app/webhooks') },
      { id: 'nav-schedules', label: 'Schedules', group: 'Navigation', icon: CalendarClock, action: go('/app/schedules') },
      { id: 'nav-activity', label: 'Activity', group: 'Navigation', icon: Activity, action: go('/app/activity') },
      { id: 'nav-settings', label: 'Settings', group: 'Navigation', icon: Settings, action: go('/app/settings') },
      { id: 'nav-docs', label: 'Documentation', group: 'Navigation', icon: BookOpen, action: go('/app/docs') },
      ...BUILTIN_TEMPLATES.slice(0, 6).map((tpl) => ({
        id: `tpl-${tpl.slug}`,
        label: `Template: ${tpl.name}`,
        group: 'Templates',
        icon: LayoutGrid,
        action: go(`/app/templates?preview=${tpl.slug}`),
      })),
    ];
  }, [navigate, setOpen, theme, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) => item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[85] flex items-start justify-center pt-[12vh] px-4" role="dialog" aria-modal="true" aria-label="Command palette">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-xl surface-card rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--fc-border)]">
              <Search className="w-4 h-4 text-[var(--fc-text-subtle)] shrink-0" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to a page, template, or action..."
                className="w-full bg-transparent text-sm text-[var(--fc-text)] placeholder:text-[var(--fc-text-subtle)] focus:outline-none"
              />
              <kbd className="font-mono-tabular text-[11px] text-[var(--fc-text-subtle)] px-1.5 py-0.5 border border-[var(--fc-border)] rounded">
                Esc
              </kbd>
            </div>
            <div className="max-h-[340px] overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <p className="text-sm text-[var(--fc-text-muted)] px-3 py-8 text-center">
                  No matching commands found.
                </p>
              ) : (
                filtered.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.action}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left text-sm text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] transition-colors"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon className="w-4 h-4 text-[var(--fc-text-muted)] shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="text-xs text-[var(--fc-text-subtle)] shrink-0">{item.group}</span>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
