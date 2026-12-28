import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Bell, Radio, AlertTriangle, CheckCircle2, Shield, X, Clock } from 'lucide-react';

interface NotificationDrawerProps {
  userRole?: string;
  demoMode?: boolean;
  isOpen: boolean;
  onClose: () => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({ isOpen, onClose, userRole, demoMode = false }) => {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
      if (event.key !== 'Tab') return;
      const controls = panel.current?.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex="0"]');
      if (!controls?.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; previous?.focus(); };
  }, [isOpen]);

  const notifications = demoMode ? [
    {
      id: 'n-1',
      title: 'QRT Patrol Dispatched at Library Gate',
      time: '5 mins ago',
      type: 'dispatch',
      read: false,
      desc: 'Officer Vikram S. assigned to high-lumen evening patrol.',
    },
    {
      id: 'n-2',
      title: 'Incident #CASE-8941 AI Score Updated',
      time: '45 mins ago',
      type: 'ai',
      read: false,
      desc: 'Risk score elevated to 78 (High Severity) based on darkness factor.',
    },
  ] : [];

  return (
    <AnimatePresence>{isOpen && <motion.div className="notification-backdrop fixed inset-0 z-50 flex justify-end bg-espresso-900/40 backdrop-blur-xs" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .2 }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <motion.div ref={panel} role="dialog" aria-modal="true" aria-labelledby="notification-title" tabIndex={-1} initial={{ x: reduced ? 0 : 24 }} animate={{ x: 0 }} exit={{ x: reduced ? 0 : 24 }} transition={{ duration: reduced ? 0 : .24 }} className="notification-panel w-full max-w-sm bg-white h-full p-6 border-l border-sand-300 shadow-warm-lg flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between border-b border-sand-200 pb-4 mb-4">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-terracotta-500" />
              <h3 id="notification-title" className="font-serif text-xl font-bold text-espresso-900">Notifications</h3>
            </div>
            <button type="button" aria-label="Close notifications" onClick={onClose} className="text-espresso-400 hover:text-espresso-900 font-bold">
              <span aria-hidden="true">✕</span>
            </button>
          </div>

          <div className="space-y-3">
            {!notifications.length && <p className="text-sm text-espresso-500">No notifications yet.</p>}
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 rounded-2xl border text-xs space-y-1 transition-colors ${
                  !n.read ? 'bg-terracotta-50/50 border-terracotta-200' : 'bg-sand-50 border-sand-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-espresso-900">{n.title}</span>
                  <span className="font-mono text-[10px] text-espresso-400">{n.time}</span>
                </div>
                <p className="text-espresso-600 leading-snug">{n.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full py-2.5 bg-espresso-900 text-white rounded-xl text-xs font-bold hover:bg-terracotta-600 transition-colors"
        >
          Close Drawer
        </button>
      </motion.div>
    </motion.div>}</AnimatePresence>
  );
};
