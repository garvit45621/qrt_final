import React, { useEffect, useState } from 'react';
import { Activity, BarChart3, Bell, Building2, ChevronDown, ChevronRight, FileText, Globe, LayoutDashboard, Lightbulb, Lock, LogOut, Menu, Radio, Scale, Settings2, Users, X } from 'lucide-react';
import { UserRole } from './components/modules/RoleSimulatorBar';
import { PortalGateway, FeatureDestination } from './components/auth/PortalGateway';
import { InfrastructureSpotReporter } from './components/modules/InfrastructureSpotReporter';
import { SecurityDispatchDashboard } from './components/modules/SecurityDispatchDashboard';
import { PoshCommitteePortal } from './components/modules/PoshCommitteePortal';
import { SystemAdminPreventionEngine } from './components/modules/SystemAdminPreventionEngine';
import { SafetyAnalyticsHub } from './components/modules/SafetyAnalyticsHub';
import { PrivacyProtectionCenter } from './components/modules/PrivacyProtectionCenter';
import { CommunityWatchFeed } from './components/modules/CommunityWatchFeed';
import { NotificationDrawer } from './components/modules/NotificationDrawer';
import { WhatsAppContactModal } from './components/modules/WhatsAppContactModal';
import { AskAgnesCopilot } from './components/modules/AskAgnesCopilot';
import { LanguageProvider, useLanguage, Language } from './context/LanguageContext';
import { SurakshaMark } from './components/SurakshaMark';

export type NavTab = 'hub' | 'report' | 'darkspot' | 'community' | 'dispatch' | 'posh' | 'admin' | 'analytics' | 'privacy';
type StaffRole = Exclude<UserRole, 'student'>;
type StaffUser = { role: StaffRole; name: string; id: string };
type NavItem = { id: NavTab; label: string; icon: typeof Activity; description: string };

const items: Partial<Record<NavTab, NavItem>> = {
  dispatch: { id: 'dispatch', label: 'Security operations', icon: Radio, description: 'Monitor incoming alerts and coordinate campus responses.' },
  posh: { id: 'posh', label: 'Committee cases', icon: Scale, description: 'Review confidential committee workflows and case activity.' },
  admin: { id: 'admin', label: 'Prevention center', icon: LayoutDashboard, description: 'Review campus risk patterns and prevention actions.' },
  community: { id: 'community', label: 'Community watch', icon: Users, description: 'Review community reports and endorsements.' },
  darkspot: { id: 'darkspot', label: 'Infrastructure', icon: Lightbulb, description: 'Review and report campus lighting hazards.' },
  analytics: { id: 'analytics', label: 'Safety analytics', icon: BarChart3, description: 'Explore campus safety trends and response metrics.' },
  privacy: { id: 'privacy', label: 'Privacy & audit', icon: Lock, description: 'Review privacy controls and audit information.' },
};
const roleTabs: Record<StaffRole, NavTab[]> = {
  officer: ['dispatch', 'community', 'darkspot', 'analytics'],
  posh: ['posh', 'community', 'analytics', 'privacy'],
  admin: ['admin', 'community', 'darkspot', 'analytics', 'privacy'],
  superadmin: ['admin', 'community', 'darkspot', 'analytics', 'privacy'],
};
const roleLabels: Record<StaffRole, string> = { officer: 'Security personnel', posh: 'Committee member', admin: 'Campus administrator', superadmin: 'System administrator' };

function Workspace() {
  const { lang, setLang, languages } = useLanguage();
  const [user, setUser] = useState<StaffUser | null>(null);
  const [tab, setTab] = useState<NavTab>('dispatch');
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [settings, setSettings] = useState(false);

  const login = (role: UserRole, details: { name: string; id: string }, destination?: FeatureDestination) => {
    if (role === 'student') return;
    setUser({ role, ...details });
    setTab(destination && roleTabs[role].includes(destination) ? destination : roleTabs[role][0]);
  };
  const logout = () => {
    setUser(null);
    setMenuOpen(false);
    setNotifications(false);
    setSettings(false);
  };
  if (!user) return <PortalGateway onLogin={login} currentLang={lang} onLangChange={setLang}/>;

  const nav = roleTabs[user.role].map(id => items[id]!);
  const current = items[tab] || nav[0];
  return (
    <div className="workspace-shell">
      {menuOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)}/>}
      <aside className={'workspace-sidebar' + (menuOpen ? ' open' : '')}>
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
          <div className="account-identity"><span className="avatar">{user.name.split(' ').filter(Boolean).slice(0, 2).map(n => n[0]).join('')}</span><span><strong>{user.name}</strong><small>{roleLabels[user.role]}</small></span></div>
          <button className="sidebar-logout" onClick={logout}><LogOut size={17}/> End demo session</button>
        </div>
      </aside>
      <div className="workspace-main">
        <header className="workspace-topbar">
          <div className="breadcrumb"><button className="menu-toggle" aria-label="Open navigation" onClick={() => setMenuOpen(true)}><Menu size={21}/></button><span>Workspace</span><ChevronRight size={15}/><strong>{current.label}</strong></div>
          <div className="topbar-actions">
            <label className="language-control"><Globe size={16}/><select aria-label="Language" value={lang} onChange={e => setLang(e.target.value as Language)}>{languages.map(l => <option key={l.id} value={l.id}>{l.native}</option>)}</select><ChevronDown size={14}/></label>
            <button className="icon-control" title="Notifications" aria-label="Notifications" onClick={() => setNotifications(true)}><Bell size={19}/></button>
            <button className="icon-control" title="WhatsApp configuration" aria-label="WhatsApp configuration" onClick={() => setSettings(true)}><Settings2 size={19}/></button>
          </div>
        </header>
        <main className="workspace-content">
          <div className="page-heading"><div className="eyebrow"><span className="eyebrow-line"/> Personnel workspace</div><h1>{current.label}</h1><p>{current.description}</p></div>
          <div className="module-content">
            {tab === 'dispatch' && <SecurityDispatchDashboard/>}
            {tab === 'posh' && <PoshCommitteePortal/>}
            {tab === 'admin' && <SystemAdminPreventionEngine/>}
            {tab === 'community' && <CommunityWatchFeed role={user.role}/>}
            {tab === 'darkspot' && <InfrastructureSpotReporter/>}
            {tab === 'analytics' && <SafetyAnalyticsHub/>}
            {tab === 'privacy' && <PrivacyProtectionCenter/>}
          </div>
        </main>
      </div>
      <AskAgnesCopilot userRole={user.role}/>
      <NotificationDrawer isOpen={notifications} onClose={() => setNotifications(false)}/>
      <WhatsAppContactModal isOpen={settings} onClose={() => setSettings(false)} initialName={user.name} initialId={user.id} onSaved={() => setSettings(false)}/>
    </div>
  );
}

type Palette = 'campus-teal' | 'response-blue' | 'forest-safety' | 'aurora-mint' | 'midnight-cobalt' | 'obsidian-violet' | 'citrus-pop' | 'sky-bloom' | 'peach-sorbet' | 'lilac-fizz';
const palettes: { id: Palette; label: string; swatch: string }[] = [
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
  const [palette, setPalette] = useState<Palette>(() => {
    try {
      const saved = window.localStorage.getItem('suraksha-palette');
      return palettes.some(option => option.id === saved) ? saved as Palette : 'campus-teal';
    } catch { return 'campus-teal'; }
  });
  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    try { window.localStorage.setItem('suraksha-palette', palette); } catch { /* local preview still works */ }
  }, [palette]);
  return <div className="palette-preview" aria-label="Local color palette preview">
    <span className="palette-preview-label">Preview palette</span>
    <div className="palette-preview-options">
      {palettes.map(option => <button key={option.id} type="button" className={palette === option.id ? 'selected' : ''} aria-pressed={palette === option.id} onClick={() => setPalette(option.id)}>
        <span className="palette-swatch" style={{ background: option.swatch }}/>{option.label}
      </button>)}
    </div>
  </div>;
}

export default function App() {
  return <LanguageProvider><Workspace/>{import.meta.env.DEV && <PalettePreview/>}</LanguageProvider>;
}
