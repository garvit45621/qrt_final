import { WalkingRoutes } from './components/modules/WalkingRoutes';
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { clearStaffSession } from './api/client';
const QRTResponderDashboard = lazy(() => import('./components/modules/QRTResponderDashboard').then(module => ({ default: module.QRTResponderDashboard })));
const QRTAgnesRescuePlan = lazy(() => import('./components/modules/QRTAgnesRescuePlan').then(module => ({ default: module.QRTAgnesRescuePlan })));
const QrtMedicalChatbot = lazy(() => import('./components/modules/QrtMedicalChatbot').then(module => ({ default: module.QrtMedicalChatbot })));
const AdminHeatmapSection = lazy(() => import('./components/modules/AdminHeatmapSection').then(module => ({ default: module.AdminHeatmapSection })));
const AdminFeedbackSection = lazy(() => import('./components/modules/AdminFeedbackSection').then(module => ({ default: module.AdminFeedbackSection })));
const AdminTrackProgress = lazy(() => import('./components/modules/AdminTrackProgress').then(module => ({ default: module.AdminTrackProgress })));
const SystemAdminHome = lazy(() => import('./components/modules/SystemAdminHome').then(module => ({ default: module.SystemAdminHome })));
import { WorkspaceErrorBoundary } from './components/motion/WorkspaceErrorBoundary';
import { Activity, BarChart3, Bell, Building2, ChevronDown, ChevronRight, ClipboardCheck, FileText, Flame, Globe, HeartPulse, LayoutDashboard, Lightbulb, Lock, LogOut, Menu, MessageSquareHeart, Radio, Route, Scale, Settings2, ShieldCheck, Users, X } from 'lucide-react';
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
import { SOSLocationSharing } from './components/modules/SOSLocationSharing';
const IncidentReportWizard = lazy(() => import('./components/modules/IncidentReportWizard').then(module => ({ default: module.IncidentReportWizard })));
const AgnesSafeWalkCard = lazy(() => import('./components/modules/AgnesSafeWalkCard').then(module => ({ default: module.AgnesSafeWalkCard })));
const AgnesPhysicalRescuePlanner = lazy(() => import('./components/modules/AgnesPhysicalRescuePlanner').then(module => ({ default: module.AgnesPhysicalRescuePlanner })));
const AgnesQrtPlanner = lazy(() => import('./components/modules/AgnesQrtPlanner').then(module => ({ default: module.AgnesQrtPlanner })));
const QrtResponseCenter = lazy(() => import('./components/modules/QrtResponseCenter').then(module => ({ default: module.QrtResponseCenter })));

export type NavTab = 'hub' | 'adminhome' | 'trackprogress' | 'heatmap' | 'feedback' | 'qrt' | 'qrtplan' | 'qrtmedical' | 'report' | 'safewalk' | 'agnes' | 'response' | 'darkspot' | 'community' | 'dispatch' | 'admin' | 'analytics' | 'privacy';
type StaffRole = Exclude<UserRole, 'posh'>;
type StaffUser = { role: StaffRole; name: string; id: string; isDemo?: boolean };
type NavItem = { id: NavTab; label: string; icon: typeof Activity; description: string };

const items: Partial<Record<NavTab, NavItem>> = {
  adminhome: { id: 'adminhome', label: 'Home', icon: LayoutDashboard, description: 'Student incident reports and campus operations.' },
  trackprogress: { id: 'trackprogress', label: 'Track Progress', icon: Activity, description: 'Follow campus SOS alerts from first signal to resolution.' },
  heatmap: { id: 'heatmap', label: 'Safety heatmaps', icon: Flame, description: 'View where most SOS alerts are triggered and where dark spots are concentrated.' },
  feedback: { id: 'feedback', label: 'User feedback', icon: MessageSquareHeart, description: 'Review post-SOS ratings and feedback submitted from the mobile app.' },
  qrt: { id: 'qrt', label: 'My assignments', icon: Radio, description: 'Emergency assignments for your responder account.' },
  qrtplan: { id: 'qrtplan', label: 'Agnes Rescue Plan', icon: Route, description: 'Simple step-by-step safe route and dark-spot avoidance for your assigned SOS.' },
  qrtmedical: { id: 'qrtmedical', label: 'Medical Assistant', icon: HeartPulse, description: 'Instant first-aid and medical assistance chatbot for QRT responders.' },
  agnes: { id: 'agnes', label: 'Agnes rescue planning', icon: Activity, description: 'Review rescue routes, response telemetry and Agnes planning tools.' },
  response: { id: 'response', label: 'Response Center', icon: ClipboardCheck, description: 'Manage responder readiness, assistance requests and post-incident work.' },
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
  student: [],
  qrt: ['qrt', 'qrtplan', 'qrtmedical'],
  officer: ['dispatch', 'community'],
  admin: ['admin', 'community', 'darkspot', 'analytics'],
  superadmin: ['adminhome', 'trackprogress', 'heatmap', 'feedback', 'analytics'],
};
const roleLabels: Record<StaffRole, string> = { student: 'Student', officer: 'Security Officer', qrt: 'QRT Responder', admin: 'Admin', superadmin: 'Admin' };

function Workspace() {
  const { lang, setLang, languages } = useLanguage();
  const [user, setUser] = useState<StaffUser | null>(null);
  const [tab, setTab] = useState<NavTab>('dispatch');
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [settings, setSettings] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [sosRequest, setSosRequest] = useState(0);
  const [selectedRescueSosId, setSelectedRescueSosId] = useState<string | null>(null);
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
    if (role === 'posh') return;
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
  if (!user && ['/login', '/admin/login', '/workspace', '/signup', '/forgot-password'].includes(accountPath)) return <AccountPages key={accountPath} mode={accountPath === '/admin/login' ? 'admin' : accountPath === '/signup' ? 'signup' : accountPath === '/forgot-password' ? 'recovery' : 'login'} onLogin={login}/>;
  if (!user) return <PortalGateway currentLang={lang} onLangChange={setLang}/>;

  const nav = roleTabs[user.role].map(id => items[id]!);
  const current = items[tab] || nav[0];
  return (
    <div className="workspace-shell">
      {menuOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)}/>}
      <aside ref={sidebar} id="workspace-navigation" className={'workspace-sidebar' + (menuOpen ? ' open' : '')}>
        <div className="sidebar-brand">
          <a
            href="/"
            className="brand-lockup"
            aria-label="Suraksha home"
            style={{ textDecoration: 'none', color: 'inherit', cursor: 'pointer' }}
            onClick={(e) => {
              e.preventDefault();
              logout();
              window.history.replaceState(null, '', '/');
            }}
          >
            <span className="brand-mark"><SurakshaMark size={32}/></span>
            <span><strong>Suraksha</strong><small>Personnel workspace</small></span>
          </a>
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
            {user.role === 'qrt' && <button className="agnes-topbar-link" type="button" onClick={() => setTab('agnes')} aria-label="Open Agnes rescue planner"><Activity size={16}/> Agnes rescue planner</button>}
            <SOSLocationSharing userId={user.id} openRequest={sosRequest}/>
            <label className="language-control"><Globe size={16}/><select aria-label="Language" value={lang} onChange={e => setLang(e.target.value as Language)}>{languages.map(l => <option key={l.id} value={l.id}>{l.native}</option>)}</select><ChevronDown size={14}/></label>
            <button className="icon-control" title="Notifications" aria-label="Notifications" onClick={() => setNotifications(true)}><Bell size={19}/></button>
            {user.role === 'superadmin' && <button className="icon-control" title="WhatsApp configuration" aria-label="WhatsApp configuration" onClick={() => setSettings(true)}><Settings2 size={19}/></button>}
          </div>
        </header>
        <main className="workspace-content">
          <div className="page-heading"><h1 id="workspace-title" tabIndex={-1}>{current.label}</h1><p>{current.description}</p></div>
          <div className="module-content"><WorkspaceErrorBoundary key={tab}><WorkspaceTransition><Suspense fallback={<LoadingSurface/>}>
            {tab === 'qrt' && <QRTResponderDashboard onOpenRescuePlan={(sosId) => { setSelectedRescueSosId(sosId); setTab('qrtplan'); }}/>}
            {tab === 'qrtplan' && <QRTAgnesRescuePlan initialSosId={selectedRescueSosId}/>}
            {tab === 'qrtmedical' && <QrtMedicalChatbot/>}
            {tab === 'agnes' && user.role === 'qrt' && <AgnesQrtPlanner/>}
            {tab === 'response' && user.role === 'qrt' && <QrtResponseCenter/>}
            {tab === 'heatmap' && <AdminHeatmapSection/>}
            {tab === 'feedback' && <AdminFeedbackSection/>}
            {tab === 'adminhome' && <SystemAdminHome/>}
            {tab === 'trackprogress' && <AdminTrackProgress/>}
            {tab === 'report' && <IncidentReportWizard onComplete={() => setTab('dispatch')}/>}
            {tab === 'safewalk' && (user.role === 'officer' && !user.isDemo ? <section className="safety-panel"><h2>SafeWalk</h2><WalkingRoutes/></section> : <AgnesSafeWalkCard onTriggerSOS={() => setSosOpen(true)}/>)}
            {tab === 'dispatch' && <SecurityDispatchDashboard demoMode={Boolean(user.isDemo)}/>}
            {tab === 'agnes' && user.role !== 'qrt' && (user.role === 'officer' && !user.isDemo ? <div className="loading-surface"><h2>Agnes rescue planning</h2><p>No verified rescue planning session is available yet. Assigned emergencies and routes appear in Security operations.</p></div> : <AgnesPhysicalRescuePlanner/>)}
            {tab === 'admin' && <EstatesWorkspace/>}
            {tab === 'community' && <CommunityWatchFeed role={user.role}/>}
            {tab === 'darkspot' && <InfrastructureSpotReporter/>}
            {tab === 'analytics' && <SafetyAnalyticsHub/>}
            {tab === 'privacy' && <PrivacyProtectionCenter system={user.role==='superadmin'}/>}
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

export default function App() {
  return <MotionConfig reducedMotion="user"><LanguageProvider><Workspace/></LanguageProvider></MotionConfig>;
}
