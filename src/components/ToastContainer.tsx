import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useAppStore } from '../stores/appStore';

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  const dismiss = useAppStore((s) => s.dismissToast);

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2.5 w-[min(92vw,360px)] pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const Icon =
            toast.variant === 'success'
              ? CheckCircle2
              : toast.variant === 'error'
                ? AlertCircle
                : toast.variant === 'warning'
                  ? TriangleAlert
                  : Info;
          const color =
            toast.variant === 'success'
              ? 'text-[#16A34A] dark:text-[#22C55E]'
              : toast.variant === 'error'
                ? 'text-[#DC2626] dark:text-[#EF4444]'
                : toast.variant === 'warning'
                  ? 'text-[#D97706] dark:text-[#F59E0B]'
                  : 'text-[#2563EB] dark:text-[#3B82F6]';

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto surface-card rounded-xl px-4 py-3 shadow-xl flex items-start gap-3"
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${color}`} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--fc-text)] leading-tight">{toast.title}</p>
                {toast.description && (
                  <p className="text-xs text-[var(--fc-text-muted)] mt-1 leading-relaxed">{toast.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="text-[var(--fc-text-subtle)] hover:text-[var(--fc-text)] p-0.5 rounded-md transition-colors shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
