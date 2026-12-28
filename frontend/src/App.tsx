import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { clearStaffSession } from './api/client';
const QRTResponderDashboard = lazy(() => import('./components/modules/QRTResponderDashboard').then(module => ({ default: module.QRTResponderDashboard })));
const StaffAdministration = lazy(() => import('./components/modules/StaffAdministration').then(module => ({ default: module.StaffAdministration })));
const SystemAdminHome = lazy(() => import('./components/modules/SystemAdminHome').then(module => ({ default: module.SystemAdminHome })));
import { WorkspaceErrorBoundary } from './components/motion/WorkspaceErrorBoundary';
import { Activity, BarChart3, Bell, Building2, ChevronDown, ChevronRight, FileText, Globe, LayoutDashboard, Lightbulb, Lock, LogOut, Menu, Radio, Scale, Settings2, ShieldCheck, Users, X } from 'lucide-react';
import { UserRole } from './components/modules/RoleSimulatorBar';
import { PortalGateway, FeatureDestination } from './components/auth/PortalGateway';
import { AccountPages } from './components/auth/AccountPages';
const InfrastructureSpotReporter = lazy(() => import('./components/modules/InfrastructureSpotReporter').then(module => ({ default: module.InfrastructureSpotReporter })));
const SecurityDispatchDashboard = lazy(() => import('./components/modules/SecurityDispatchDashboard').then(module => ({ default: module.SecurityDispatchDashboard })));
const EstatesWorkspace = lazy(() => import('./components/modules/EstatesWorkspace').then(module => ({ default: module.EstatesWorkspace })));
const SafetyAnalyticsHub = lazy(() => import('./components/modules/SafetyAnalyticsHub').then(module => ({ default: module.SafetyAnalyticsHub })));
const PrivacyProtectionCenter = lazy(() => import('./components/modules/PrivacyProtectionCenter').then(module => ({ default: module.PrivacyProtectionCenter })));
const CommunityWatchFeed = lazy(() => import('./components/modules/CommunityWatchFeed').then(module => ({ default: module.CommunityWatchFeed })));
import { NotificationDrawer } from './components/modules/NotificationDrawer';
import { WhatsAppContactModal } from './components/modules/WhatsAppContactModal';
import { AskAgnesCopilot } from './components/modules/AskAgnesCopilot';
import { LanguageProvider, useLanguage, Language } from './context/LanguageContext';
import { SurakshaMark } from './components/SurakshaMark';
import { WorkspaceTransition } from './components/motion/WorkspaceTransition';
import { LoadingSurface } from './components/motion/WorkspaceTransition';
import { SOSLiquidTakeover } from './components/motion/SOSLiquidTakeover';

const IncidentReportWizard = lazy(() => import('./components/modules/IncidentReportWizard').then(module => ({ default: module.IncidentReportWizard })));
const AgnesSafeWalkCard = lazy(() => import('./components/modules/AgnesSafeWalkCard').then(module => ({ default: module.AgnesSafeWalkCard })));
const AgnesPhysicalRescuePlanner = lazy(() => import('./components/modules/AgnesPhysicalRescuePlanner').then(module => ({ default: module.AgnesPhysicalRescuePlanner })));

export type NavTab = 'hub' | 'adminhome' | 'staff' | 'qrt' | 'report' | 'safewalk' | 'agnes' | 'darkspot' | 'community' | 'dispatch' | 'admin' | 'analytics' | 'privacy';
type StaffRole = Exclude<UserRole, 'student' | 'posh'>;
type StaffUser = { role: StaffRole; name: string; id: string; isDemo?: boolean };
type NavItem = { id: NavTab; label: string; icon: typeof Activity; description: string };

const items: Partial<Record<NavTab, NavItem>> = {
  adminhome: { id: 'adminhome', label: 'Home', icon: LayoutDashboard, description: 'Your college, team and campus location.' },
  staff: { id: 'staff', label: 'Staff & permissions', icon: Users, description: 'Manage authorized staff accounts and their assigned roles.' },
  qrt: { id: 'qrt', label: 'My assignments', icon: Radio, description: 'Emergency assignments for your responder account.' },
  agnes: { id: 'agnes', label: 'Agnes rescue planning', icon: Activity, description: 'Review rescue routes, response telemetry and Agnes planning tools.' },
  report: { id: 'report', label: 'Incident reporting', icon: FileText, description: 'Record a campus safety concern and supporting details.' },
  safewalk: { id: 'safewalk', label: 'SafeWalk', icon: ShieldCheck, description: 'Plan an accompanied journey with Agnes campus route guidance.' },
  dispatch: { id: 'dispatch', label: 'Security operations', icon: Radio, description: 'Monitor incoming alerts and coordinate campus responses.' },
  admin: { id: 'admin', label: 'Prevention center', icon: LayoutDashboard, description: 'Review campus risk patterns and prevention actions.' },
  community: { id: 'community', label: 'Community watch', icon: Users, description: 'Review community reports and endorsements.' },
  darkspot: { id: 'darkspot', label: 'Infrastructure', icon: Lightbulb, description: 'Review and report campus lighting hazards.' },
  analytics: { id: 'analytics', label: 'Safety analytics', icon: BarChart3, description: 'Explore campus safety trends and response metrics.' },
  privacy: { id: 'privacy', label: 'Privacy & audit', icon: Lock, description: 'Review privacy controls and audit information.' },
};
const roleTabs: Record<StaffRole, NavTab[]> = {
  qrt: ['qrt'],
  officer: ['dispatch', 'agnes', 'community', 'darkspot', 'report', 'safewalk', 'analytics'],
  admin: ['admin', 'community', 'darkspot', 'analytics', 'privacy'],
  superadmin: ['adminhome', 'staff', 'analytics', 'privacy'],
};
const roleLabels: Record<StaffRole, string> = { officer: 'Security Officer', qrt: 'QRT Responder', admin: 'Estates Admin', superadmin: 'System Admin' };

function Workspace() {
  const { lang, setLang, languages } = useLanguage();
  const [user, setUser] = useState<StaffUser | null>(null);
  const [tab, setTab] = useState<NavTab>('dispatch');
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [settings, setSettings] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sidebar.current?.querySelector<HTMLButtonElement>('.mobile-close')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
      if (event.key !== 'Tab') return;
      const buttons = sidebar.current?.querySelectorAll<HTMLButtonElement>('button');
      if (!buttons?.length) return;
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [menuOpen]);
  useEffect(() => {
    if (!user) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.getElementById('workspace-title')?.focus({ preventScroll: true });
  }, [tab, user]);

  const login = (role: UserRole, details: { name: string; id: string; isDemo?: boolean }, destination?: FeatureDestination) => {
    if (role === 'student' || role === 'posh') return;
    window.history.replaceState(null, '', '/workspace');
    setUser({ role, ...details });
    setTab(destination && roleTabs[role].includes(destination) ? destination : roleTabs[role][0]);
  };
  const logout = () => {
    clearStaffSession();
    window.history.replaceState(null, '', '/login');
    setUser(null);
    setMenuOpen(false);
    setNotifications(false);
    setSettings(false);
  };
  const accountPath = window.location.pathname.replace(/\/$/, '');
  if (!user && ['/login', '/workspace', '/signup', '/forgot-password'].includes(accountPath)) return <AccountPages key={accountPath} mode={accountPath === '/signup' ? 'signup' : accountPath === '/forgot-password' ? 'recovery' : 'login'} onLogin={login}/>;
  if (!user) return <><PortalGateway currentLang={lang} onLangChange={setLang}/>{import.meta.env.DEV && <PalettePreview/>}</>;

  const nav = roleTabs[user.role].map(id => items[id]!);
  const current = items[tab] || nav[0];
  return (
    <div className="workspace-shell">
      {menuOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)}/>}
      <aside ref={sidebar} id="workspace-navigation" className={'workspace-sidebar' + (menuOpen ? ' open' : '')}>
        <div className="sidebar-brand"><div className="brand-lockup"><span className="brand-mark"><SurakshaMark size={32}/></span><span><strong>Suraksha</strong><small>Personnel workspace</small></span></div>
          <button className="mobile-close" aria-label="Close navigation" onClick={() => setMenuOpen(false)}><X size={20}/></button>
        </div>
        <div className="sidebar-section-label">Workspace</div>
        <nav className="sidebar-nav" aria-label="Workspace navigation">
          {nav.map(({id, label, icon: Icon}) => <button key={id} className={'sidebar-link' + (tab === id ? ' active' : '')} aria-current={tab === id ? 'page' : undefined} onClick={() => { setTab(id); setMenuOpen(false); }}>
            <Icon size={19}/><span>{label}</span>{tab === id && <ChevronRight className="nav-arrow" size={16}/>}
          </button>)}
        </nav>
        <div className="sidebar-account">
          <div className="account-identity"><span className="avatar">{user.name.split(' ').filter(Boolean).slice(0, 2).map(n => n[0]).join('')}</span><span><strong>{user.name}</strong><small>{roleLabels[user.role]}{user.isDemo ? ' · Demo' : ''}</small></span></div>
          <button className="sidebar-logout" onClick={logout}><LogOut size={17}/> Sign out</button>
        </div>
      </aside>
      <div className="workspace-main">
        <header className="workspace-topbar">
          <div className="breadcrumb"><button className="menu-toggle" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workspace-navigation" onClick={() => setMenuOpen(true)}><Menu size={21}/></button><span>Workspace</span><ChevronRight size={15}/><strong>{current.label}</strong></div>
          <div className="topbar-actions">
            <label className="language-control"><Globe size={16}/><select aria-label="Language" value={lang} onChange={e => setLang(e.target.value as Language)}>{languages.map(l => <option key={l.id} value={l.id}>{l.native}</option>)}</select><ChevronDown size={14}/></label>
            <button className="icon-control" title="Notifications" aria-label="Notifications" onClick={() => setNotifications(true)}><Bell size={19}/></button>
            {user.role === 'superadmin' && <button className="icon-control" title="WhatsApp configuration" aria-label="WhatsApp configuration" onClick={() => setSettings(true)}><Settings2 size={19}/></button>}
          </div>
        </header>
        <main className="workspace-content">
          <div className="page-heading"><h1 id="workspace-title" tabIndex={-1}>{current.label}</h1><p>{current.description}</p></div>
          <div className="module-content"><WorkspaceErrorBoundary key={tab}><WorkspaceTransition><Suspense fallback={<LoadingSurface/>}>
            {tab === 'qrt' && <QRTResponderDashboard/>}
            {tab === 'staff' && <StaffAdministration/>}
            {tab === 'adminhome' && <SystemAdminHome onOpenStaff={() => setTab('staff')}/>}
            {tab === 'report' && <IncidentReportWizard onComplete={() => setTab('dispatch')}/>}
            {tab === 'safewalk' && (user.role === 'officer' && !user.isDemo ? <div className="loading-surface"><h2>SafeWalk</h2><p>No verified SafeWalk sessions are available in this account yet.</p></div> : <AgnesSafeWalkCard onTriggerSOS={() => setSosOpen(true)}/>)}
            {tab === 'dispatch' && <SecurityDispatchDashboard demoMode={Boolean(user.isDemo)} onNavigateToAgnes={() => setTab('agnes')}/>}
            {tab === 'agnes' && (user.role === 'officer' && !user.isDemo ? <div className="loading-surface"><h2>Agnes rescue planning</h2><p>No verified rescue planning session is available yet. Assigned emergencies and routes appear in Security operations.</p></div> : <AgnesPhysicalRescuePlanner/>)}
            {tab === 'admin' && <EstatesWorkspace/>}
            {tab === 'community' && <CommunityWatchFeed role={user.role}/>}
            {tab === 'darkspot' && <InfrastructureSpotReporter/>}
            {tab === 'analytics' && <SafetyAnalyticsHub demoMode={user.role !== 'officer' || Boolean(user.isDemo)}/>}
            {tab === 'privacy' && <PrivacyProtectionCenter/>}
          </Suspense></WorkspaceTransition></WorkspaceErrorBoundary></div>
        </main>
      </div>
      <AskAgnesCopilot userRole={user.role}/>
      <SOSLiquidTakeover isOpen={sosOpen} onClose={() => setSosOpen(false)}/>
      <NotificationDrawer userRole={user.role} demoMode={Boolean(user.isDemo)} isOpen={notifications} onClose={() => setNotifications(false)}/>
      <WhatsAppContactModal isOpen={settings} onClose={() => setSettings(false)} initialName={user.name} initialId={user.id} onSaved={() => setSettings(false)}/>
    </div>
  );
}

type Palette = 'umano-orange' | 'campus-teal' | 'response-blue' | 'forest-safety' | 'aurora-mint' | 'midnight-cobalt' | 'obsidian-violet' | 'citrus-pop' | 'sky-bloom' | 'peach-sorbet' | 'lilac-fizz';
const palettes: { id: Palette; label: string; swatch: string }[] = [
  { id: 'umano-orange', label: 'UMANO orange', swatch: '#FF692E' },
  { id: 'campus-teal', label: 'Campus teal', swatch: '#164F5B' },
  { id: 'response-blue', label: 'Response blue', swatch: '#173A68' },
  { id: 'forest-safety', label: 'Forest safety', swatch: '#1E584D' },
  { id: 'aurora-mint', label: 'Aurora Mint', swatch: '#36E5BA' },
  { id: 'midnight-cobalt', label: 'Midnight Cobalt', swatch: '#4169FF' },
  { id: 'obsidian-violet', label: 'Obsidian Violet', swatch: '#7655E8' },
  { id: 'citrus-pop', label: 'Citrus Pop', swatch: '#F5B700' },
  { id: 'sky-bloom', label: 'Sky Bloom', swatch: '#39A9F5' },
  { id: 'peach-sorbet', label: 'Peach Sorbet', swatch: '#FF875E' },
  { id: 'lilac-fizz', label: 'Lilac Fizz', swatch: '#A58AF7' },
];

function PalettePreview() {
  const [expanded, setExpanded] = useState(false);
  const [palette, setPalette] = useState<Palette>(() => {
    try {
      const saved = window.localStorage.getItem('suraksha-palette-umano');
      return palettes.some(option => option.id === saved) ? saved as Palette : 'umano-orange';
    } catch { return 'umano-orange'; }
  });
  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    try { window.localStorage.setItem('suraksha-palette-umano', palette); } catch { /* local preview still works */ }
  }, [palette]);
  return <div className="palette-preview" aria-label="Local color palette preview">
    <button className="palette-preview-toggle" type="button" aria-expanded={expanded} aria-controls="palette-options" onClick={() => setExpanded(value => !value)}>
      <span className="palette-swatch" style={{ background: palettes.find(option => option.id === palette)?.swatch }}/>
      Color palette <ChevronDown size={16} style={{ transform: expanded ? 'rotate(180deg)' : undefined }}/>
    </button>
    <div id="palette-options" className="palette-preview-options" hidden={!expanded}>
      {palettes.map(option => <button key={option.id} type="button" className={palette === option.id ? 'selected' : ''} aria-pressed={palette === option.id} onClick={() => setPalette(option.id)}>
        <span className="palette-swatch" style={{ background: option.swatch }}/>{option.label}
      </button>)}
    </div>
  </div>;
}

export default function App() {
  return <MotionConfig reducedMotion="user"><LanguageProvider><Workspace/></LanguageProvider></MotionConfig>;
}
