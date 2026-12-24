import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Enforce native-like no-zoom behavior on mobile phones (including iOS Safari pinch/double-tap zoom)
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const isMobilePhone = () => window.matchMedia('(max-width: 767px)').matches;

  const preventGesture = (event: Event) => {
    if (isMobilePhone()) {
      event.preventDefault();
    }
  };

  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('gesturechange', preventGesture, { passive: false });
  document.addEventListener('gestureend', preventGesture, { passive: false });

  // Block multi-touch pinch zoom on mobile phones
  document.addEventListener(
    'touchmove',
    (event) => {
      if (isMobilePhone() && event.touches.length > 1) {
        event.preventDefault();
      }
    },
    { passive: false }
  );

  // Block double-tap zoom on mobile phones while preserving normal taps & scrolling
  let lastTouchEnd = 0;
  document.addEventListener(
    'touchend',
    (event) => {
      if (!isMobilePhone()) return;
      const now = Date.now();
      if (now - lastTouchEnd <= 300 && event.touches.length === 0) {
        const target = event.target as HTMLElement | null;
        const isInteractiveInput = target?.closest('input, textarea, select, [contenteditable="true"]');
        if (!isInteractiveInput) {
          event.preventDefault();
        }
      }
      lastTouchEnd = now;
    },
    { passive: false }
  );
}

createRoot(document.getElementById('root')!).render(<App />);
