import { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export function WorkspaceTransition({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  return <motion.div
    className="workspace-transition"
    initial={reduced ? false : { opacity: 0, y: 14 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: reduced ? 0 : .28, ease: [.22, 1, .36, 1] }}
  >{children}</motion.div>;
}

export function LoadingSurface({ label = 'Loading workspace' }: { label?: string }) {
  return <div className="loading-surface" role="status" aria-live="polite">
    <span className="sr-only">{label}</span>
    <div className="skeleton skeleton-heading"/>
    <div className="skeleton-grid">{[0, 1, 2].map(item => <div key={item} className="skeleton skeleton-card"/>)}</div>
  </div>;
}
