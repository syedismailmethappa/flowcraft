import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { HeroWorkflowDemo } from '../components/HeroWorkflowDemo';

export function LandingPage() {
  return (
    <div className="relative min-h-[100dvh] w-full max-w-full overflow-x-clip overflow-y-auto flex flex-col bg-[#07080D] text-slate-100">
      {/* Subtle 3D perspective background environment */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(60% 45% at 50% 8%, rgba(234, 75, 113, 0.18), transparent 65%), radial-gradient(50% 45% at 20% 40%, rgba(245, 166, 35, 0.14), transparent 70%), radial-gradient(55% 50% at 85% 60%, rgba(255, 179, 199, 0.11), transparent 72%)',
          }}
        />
        <div className="fc-floor-grid absolute inset-x-[-20%] bottom-[-22%] h-[58vh] opacity-65" />
      </div>

      {/* Ultra-simple Top Bar: Brand + Sign In / Sign Up only */}
      <header className="relative z-30 h-16 px-4 sm:px-8 border-b border-white/[0.06] bg-[#07080D]/70 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-6">
          <Link to="/" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <BrandMark className="w-6 h-6" />
            <span className="text-base font-semibold tracking-tight text-white">
              X8N AI
            </span>
          </Link>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/auth/sign-in"
              className="inline-flex items-center justify-center px-4 py-2 min-h-[40px] rounded-xl text-sm font-medium text-slate-200 border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>
            <Link
              to="/auth/sign-up"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-[#EA4B71] to-[#F5A623] hover:from-[#D63B61] hover:to-[#DF9112] text-white text-sm font-semibold shadow-[0_0_24px_-6px_rgba(234,75,113,0.72)] transition-all whitespace-nowrap shrink-0"
            >
              <span>Sign Up</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Focused Single-Screen 3D Showcase */}
      <main className="relative z-10 flex-1 flex flex-col justify-center px-4 sm:px-6 py-10 sm:py-14 lg:py-12">
        <div className="max-w-7xl w-full mx-auto flex flex-col items-center text-center">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-2xl"
          >
            <h1
              className="font-bold tracking-tight text-white leading-[1.08]"
              style={{ fontSize: 'clamp(2.15rem, 4.4vw, 3.6rem)', textWrap: 'balance' }}
            >
              Build AI workflows visually
            </h1>
            <p className="mt-4 text-sm sm:text-base text-slate-400 max-w-lg mx-auto leading-relaxed">
              Connect triggers, AI reasoning, logic branches, and actions inside one calm, high-contrast workspace.
            </p>

            <div className="mt-7 flex items-center justify-center gap-3">
              <Link
                to="/auth/sign-up"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-gradient-to-r from-[#EA4B71] to-[#F5A623] hover:from-[#D63B61] hover:to-[#DF9112] text-white text-sm font-semibold shadow-[0_0_32px_-6px_rgba(234,75,113,0.72)] transition-all whitespace-nowrap shrink-0"
              >
                <span>Sign Up</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/auth/sign-in"
                className="inline-flex items-center justify-center px-6 py-3 min-h-[44px] rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-slate-100 text-sm font-medium backdrop-blur-md transition-colors whitespace-nowrap shrink-0"
              >
                <span>Sign In</span>
              </Link>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 26, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="w-full mt-10 sm:mt-12"
          >
            <HeroWorkflowDemo />
          </motion.div>
        </div>
      </main>

      {/* Quiet minimal footer */}
      <footer className="relative z-10 py-6 px-4 sm:px-8 border-t border-white/[0.05] text-center text-xs text-slate-500">
        X8N AI
      </footer>
    </div>
  );
}
