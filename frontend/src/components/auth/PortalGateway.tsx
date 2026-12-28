import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Building2, Globe, LockKeyhole, Radio, Scale, ShieldCheck, ChevronDown, LayoutDashboard, Bell, MapPin, ArrowUpRight, Users, ShieldAlert, MapPinned } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { AnimatedIntro, RotatingPhrase } from './ReferenceMotion';
import { UserRole } from '../modules/RoleSimulatorBar';
import { Language, useLanguage } from '../../context/LanguageContext';
import { checkServerHealth, apiLogin } from '../../api/client';
import { SurakshaMark } from '../SurakshaMark';
import { SafetyBridge } from '../motion/SafetyBridge';

export type FeatureDestination = 'dispatch' | 'community' | 'admin';

interface PortalGatewayProps {
  onLogin: (role: UserRole, userDetails: { name: string; id: string }, destination?: FeatureDestination) => void;
  currentLang: Language;
  onLangChange: (lang: Language) => void;
}

const workspaces = [
  { role: 'superadmin' as const, title: 'System Admin', description: 'Manage users, permissions and settings.', icon: ShieldCheck, user: { name: '', id: '' } },
  { role: 'qrt' as const, title: 'QRT Responder', description: 'Respond to assigned emergencies.', icon: ShieldAlert, user: { name: '', id: '' } },
  { role: 'officer' as const, title: 'Security Officer', description: 'Monitor alerts and coordinate responses.', icon: Radio, user: { name: '', id: '' } },
  { role: 'admin' as const, title: 'Estates Admin', description: 'Manage prevention and campus oversight.', icon: Building2, user: { name: '', id: '' } },
];

const features = [
  { title: 'Emergency response', description: 'Monitor SOS alerts and coordinate incident response from the security workspace.', icon: ShieldAlert, role: 'officer', destination: 'dispatch' as const, tone: 'blue' },
  { title: 'Community watch', description: 'Review community reports and follow up on campus safety concerns.', icon: Users, role: 'officer', destination: 'community' as const, tone: 'teal' },
  { title: 'Risk prevention', description: 'Review infrastructure hazards, safety trends and prevention actions.', icon: MapPinned, role: 'admin', destination: 'admin' as const, tone: 'amber' },
];

function CampusIllustration() {
  return (
    <div className="campus-illustration" aria-hidden="true">
      <svg viewBox="0 0 560 420" fill="none" className="campus-map-art">
        <defs>
          <pattern id="map-grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0V28" stroke="#a9a29a" strokeOpacity=".17" strokeWidth="1"/></pattern>
          <pattern id="map-blocks" width="102" height="76" patternUnits="userSpaceOnUse" patternTransform="rotate(-22)">
            <rect x="8" y="8" width="36" height="24" rx="4" fill="#e4d6c6" stroke="#bca996" strokeWidth="1"/>
            <rect x="51" y="8" width="41" height="24" rx="4" fill="#d7c8b7" stroke="#bca996" strokeWidth="1"/>
            <rect x="8" y="40" width="53" height="26" rx="4" fill="#d7c8b7" stroke="#bca996" strokeWidth="1"/>
            <rect x="68" y="40" width="24" height="26" rx="4" fill="#e4d6c6" stroke="#bca996" strokeWidth="1"/>
          </pattern>
          <radialGradient id="map-fade"><stop offset=".42" stopColor="white"/><stop offset="1" stopColor="white" stopOpacity="0"/></radialGradient>
          <mask id="map-mask"><rect width="560" height="420" fill="url(#map-fade)"/></mask>
        </defs>
        <rect width="560" height="420" fill="url(#map-grid)"/>
        <g mask="url(#map-mask)">
          <rect width="560" height="420" fill="url(#map-blocks)"/>
          <path d="M-20 324C89 292 143 264 216 212S401 120 590 60 M105 -20C154 77 212 148 279 225S386 351 441 450" stroke="#f4e9dc" strokeWidth="25"/>
          <path d="M-20 324C89 292 143 264 216 212S401 120 590 60 M105 -20C154 77 212 148 279 225S386 351 441 450" stroke="#aa9989" strokeOpacity=".65" strokeWidth="2"/>
          <path d="M126 278L216 212L275 186L354 151" stroke="var(--brand)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="7 7"/>
        </g>
        <g stroke="var(--brand)" fill="var(--brand)">
          <circle cx="216" cy="212" r="36" fillOpacity=".07" strokeOpacity=".25"/>
          <circle cx="216" cy="212" r="23" fillOpacity=".13" strokeOpacity=".5"/>
          <circle cx="216" cy="212" r="8" stroke="#f4e9dc" strokeWidth="3"/>
          <circle cx="354" cy="151" r="15" fillOpacity=".14" strokeOpacity=".5"/>
          <circle cx="354" cy="151" r="5"/>
          <circle cx="126" cy="278" r="6" stroke="#f4e9dc" strokeWidth="2"/>
        </g>
        <g fontFamily="system-ui, sans-serif" fontSize="11" fontWeight="600" fill="#29221d">
          <rect x="231" y="176" width="105" height="26" rx="7" fill="#f4e9dc" stroke="#bca996"/>
          <text x="242" y="193">Campus zone</text>
          <rect x="363" y="119" width="68" height="24" rx="7" fill="#f4e9dc" stroke="#bca996"/>
          <text x="373" y="135">Checkpoint</text>
        </g>
      </svg>
    </div>
  );
}

function DashboardPreview() {
  return (
    <div className="hero-preview" aria-hidden="true">
      <div className="preview-sidebar">
        <div className="preview-brand"><span><SurakshaMark size={21}/></span> Suraksha</div>
        <div className="preview-nav active"><LayoutDashboard size={15}/> Overview</div>
        <div className="preview-nav"><Radio size={15}/> Incidents</div>
        <div className="preview-nav"><Users size={15}/> Community</div>
        <div className="preview-nav"><MapPin size={15}/> Campus map</div>
      </div>
      <div className="preview-main">
        <div className="preview-top"><span>Operations overview</span><Bell size={16}/></div>
        <div className="preview-panels">
          <div className="preview-list">
            <strong>Incident activity</strong>
            <div className="preview-row"><span className="preview-dot"/> Response queue</div>
            <div className="preview-row"><span className="preview-dot muted"/> Campus reports</div>
            <div className="preview-row"><span className="preview-dot muted"/> Case review</div>
          </div>
          <div className="preview-map"><CampusIllustration/></div>
        </div>
      </div>
    </div>
  );
}

function FeatureArtwork({ index }: { index: number }) {
  return (
    <div className={'feature-art artwork-' + index} aria-hidden="true">
      {index === 0 && <div className="art-response">
        <div className="art-response-halo"/><div className="art-response-device">
          <div className="art-device-top"><ShieldAlert size={22}/><span>LIVE ALERT</span></div>
          <div className="art-device-pulse"><span/><span/><span/></div>
          <strong>SOS received</strong><small>Security team notified</small>
          <div className="art-device-progress"><i/></div>
        </div>
        <div className="art-response-badge"><Radio size={18}/> Response active</div>
      </div>}
      {index === 1 && <div className="art-community">
        <div className="art-community-sheet art-community-sheet-back"><span>Campus feed</span><div/><div/><div/></div>
        <div className="art-community-sheet art-community-sheet-front">
          <div className="art-community-top"><Users size={20}/><span>Community watch</span></div>
          <div className="art-community-avatar-row"><i/><i/><i/><i/></div>
          <strong>See something? Share it.</strong><small>Reports reach the right team.</small>
          <div className="art-community-button">New report <ArrowUpRight size={14}/></div>
        </div>
      </div>}
      {index === 2 && <div className="art-case">
        <div className="art-case-dots">{Array.from({ length: 25 }, (_, dot) => <i key={dot} className={dot % 7 === 0 || dot === 12 ? 'active' : ''}/>)}</div>
        <div className="art-case-file"><span><LockKeyhole size={20}/></span><strong>Private by design.</strong><small>Protected case records<br/>for committee members</small><div className="art-case-file-line"/></div>
      </div>}
      {index === 3 && <div className="art-risk">
        <div className="art-risk-map"><span className="art-risk-road road-one"/><span className="art-risk-road road-two"/><span className="art-risk-block block-one"/><span className="art-risk-block block-two"/><span className="art-risk-block block-three"/><span className="art-risk-block block-four"/></div>
        <div className="art-risk-pin pin-one"><MapPin size={19}/></div><div className="art-risk-pin pin-two"><MapPin size={19}/></div>
        <div className="art-risk-status"><span><MapPinned size={20}/></span><div><strong>Prevention in progress</strong><small>Campus risk overview</small></div></div>
      </div>}
    </div>
  );
}

export const PortalGateway: React.FC<PortalGatewayProps> = ({ onLogin, currentLang, onLangChange }) => {
  const { languages } = useLanguage();
  const reduceMotion = useReducedMotion();
  const [selected, setSelected] = useState(workspaces[0]);
  const [destination, setDestination] = useState<FeatureDestination | undefined>();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [online, setOnline] = useState<boolean | null>(null);
  const [staffId, setStaffId] = useState('');
  const [password, setPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState('');
  const signIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setSigningIn(true); setLoginError('');
    const result = await apiLogin(selected.role, { id: staffId, passkey: password });
    setSigningIn(false);
    if (!result.success) { setLoginError(result.error); return; }
    setPassword('');
    onLogin(result.user.role, result.user, destination);
  };
  const featureSection = useRef<HTMLElement>(null);
  const [navCompact, setNavCompact] = useState(false);
  const [featureNavActive, setFeatureNavActive] = useState(false);
  const [featureIndex, setFeatureIndex] = useState(0);
  const featureTrack = useRef<HTMLDivElement>(null);
  const scrollFeatures = (direction: number) => {
    const track = featureTrack.current;
    if (!track) return;
    const card = track.querySelector<HTMLElement>('.feature-card');
    const gap = parseFloat(window.getComputedStyle(track).columnGap) || 0;
    const step = (card?.offsetWidth || track.clientWidth) + gap;
    if (window.innerWidth > 900 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && featureSection.current) {
      const section = featureSection.current;
      const target = Math.max(0, Math.min(track.scrollWidth - track.clientWidth, track.scrollLeft + direction * step));
      const progress = target / Math.max(1, track.scrollWidth - track.clientWidth);
      window.scrollTo({ top: window.scrollY + section.getBoundingClientRect().top + progress * (section.offsetHeight - window.innerHeight), behavior: 'smooth' });
      return;
    }
    track.scrollBy({
      left: direction * step,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  };
  useEffect(() => { checkServerHealth().then(setOnline); }, []);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setNavCompact(window.scrollY > 180);
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const hero = document.querySelector<HTMLElement>('.gateway-hero');
        const stage = document.querySelector<HTMLElement>('.hero-scroll-stage');
        if (hero && stage && window.innerWidth > 900) {
          const progress = Math.max(0, Math.min(1, -stage.getBoundingClientRect().top / Math.max(1, stage.offsetHeight - window.innerHeight)));
          const eased = 1 - Math.pow(1 - progress, 2);
          hero.style.setProperty('--hero-scale', String(1 - eased * .13));
          hero.style.setProperty('--hero-radius', (eased * 72) + 'px');
          hero.style.setProperty('--hero-shift', (-eased * 130) + 'px');
          hero.style.setProperty('--hero-copy-opacity', String(1 - progress * .9));
          stage.style.setProperty('--bridge-reveal', String(Math.max(0, Math.min(1, (progress - .46) / .54))));
        }
        const intro = document.querySelector<HTMLElement>('.intro-statement');
        if (intro && window.innerWidth > 900) {
          const progress = Math.max(0, Math.min(1, (window.innerHeight - intro.getBoundingClientRect().top) / (window.innerHeight * .85)));
          intro.style.setProperty('--intro-reveal', String(progress));
        }
        document.querySelectorAll<HTMLElement>('.footer-wordmark').forEach(el => {
          const progress = Math.max(0, Math.min(1, (window.innerHeight - el.getBoundingClientRect().top) / window.innerHeight));
          el.style.setProperty('--footer-reveal', (1 - progress) * 60 + 'px');
        });
      }
      const section = featureSection.current;
      const track = featureTrack.current;
      if (!section || !track) return;
      const sectionTop = section.getBoundingClientRect().top;
      setFeatureNavActive(window.innerWidth > 900 && sectionTop < window.innerHeight * .3 && sectionTop + section.offsetHeight > window.innerHeight);
      if (window.innerWidth < 901 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        section.style.setProperty('--heading-reveal', '1');
        track.querySelectorAll<HTMLElement>('.feature-card').forEach(card => {
          card.style.setProperty('--card-reveal', '1');
          card.style.setProperty('--card-rise', '0px');
          card.style.setProperty('--card-tilt', '0deg');
        });
        return;
      }
      const distance = section.offsetHeight - window.innerHeight;
      const top = section.getBoundingClientRect().top;
      const entrance = Math.max(0, Math.min(1, (window.innerHeight - top) / (window.innerHeight * .86)));
      section.style.setProperty('--heading-reveal', String(Math.max(0, Math.min(1, entrance * 1.5))));
      track.querySelectorAll<HTMLElement>('.feature-card').forEach((card, index) => {
        const reveal = Math.max(0, Math.min(1, (entrance - index * .12) * 2.2));
        card.style.setProperty('--card-reveal', String(reveal));
        card.style.setProperty('--card-rise', ((1 - reveal) * (110 + index * 22)) + 'px');
        card.style.setProperty('--card-tilt', ((1 - reveal) * (index % 2 ? 8 : -8)) + 'deg');
      });
      const progress = Math.max(0, Math.min(1, -top / Math.max(1, distance)));
      setFeatureIndex(Math.round(progress * (features.length - 1)));
      track.scrollLeft = progress * (track.scrollWidth - track.clientWidth);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    motionPreference.addEventListener('change', onScroll);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      motionPreference.removeEventListener('change', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);


  return (
    <div className="gateway-page">
        <header className={'gateway-header' + (navCompact ? ' compact' : '')}>
          <div className="brand-lockup"><span className="brand-mark"><SurakshaMark size={34}/></span><span><strong>Suraksha</strong><small>Campus safety platform</small></span></div>
          <a className="hero-nav-link" href="#features">How it works</a>
          <a className="hero-nav-link" href="#workflows">Workspaces</a>
          {featureNavActive && <span className="nav-feature-progress" aria-hidden="true">{features.map((feature, index) => <i className={index === featureIndex ? 'active' : ''} key={feature.title}/>)}</span>}
          <label className="language-control"><Globe size={16}/><select aria-label="Language" value={currentLang} onChange={e => onLangChange(e.target.value as Language)}>{languages.map(l => <option key={l.id} value={l.id}>{l.native}</option>)}</select><ChevronDown size={14}/></label>
          <a className="nav-action" href="#personnel-access">Personnel access</a>
        </header>
      <div className="hero-scroll-stage"><section className="gateway-hero">

        <div className="hero-copy">
          <h1><motion.span className="hero-line" initial={{ y: 65, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: reduceMotion ? 0 : .9, ease: [.22, 1, .36, 1] }}>Campus safety,</motion.span><motion.span className="hero-line" initial={{ y: 65, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: reduceMotion ? 0 : .9, delay: reduceMotion ? 0 : .12, ease: [.22, 1, .36, 1] }}>in focus.</motion.span></h1>
          <RotatingPhrase/>
        </div>
        <motion.div initial={{ y: 100, opacity: 0, scale: .92 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ duration: reduceMotion ? 0 : 1.1, delay: reduceMotion ? 0 : .25, ease: [.22, 1, .36, 1] }}><DashboardPreview/></motion.div>
      </section></div>
      <AnimatedIntro/>
      <section className="feature-section" id="features" ref={featureSection} aria-labelledby="feature-heading">
        <div className="feature-sticky">
        <div className="feature-heading">
          <div><div className="eyebrow"><span className="eyebrow-line"/> Platform features</div><h2 id="feature-heading">Tools for safer campuses.</h2></div>
          <div className="feature-heading-actions">
            <p>Explore the workflows available to campus personnel.</p>
          </div>
        </div>
        <div className="feature-grid" id="feature-track" ref={featureTrack} tabIndex={0}
          role="region" aria-label="Scrollable platform features"
          onFocusCapture={event => {
            const card = (event.target as HTMLElement).closest<HTMLElement>('.feature-card');
            const track = featureTrack.current;
            const section = featureSection.current;
            if (!card || !track || !section) return;
            const left = card.offsetLeft - (track.firstElementChild as HTMLElement).offsetLeft;
            const maxScroll = track.scrollWidth - track.clientWidth;
            if (window.innerWidth > 900 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
              const progress = Math.min(1, left / Math.max(1, maxScroll));
              window.scrollTo({ top: window.scrollY + section.getBoundingClientRect().top + progress * (section.offsetHeight - window.innerHeight), behavior: 'instant' });
            } else {
              track.scrollTo({ left, behavior: 'instant' });
            }
          }}
          onKeyDown={event => {
            if (event.target !== event.currentTarget) return;
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
              event.preventDefault();
              scrollFeatures(event.key === 'ArrowRight' ? 1 : -1);
            }
          }}>
          {features.map(({ title, description, icon: Icon, role, destination: target, tone }, index) => (
            <article className={'feature-card feature-' + tone} key={title}>
              <FeatureArtwork index={target === 'admin' ? 3 : index}/>
              <div className="feature-body">
                <h3><Icon size={20} strokeWidth={2.1}/>{title}</h3><p>{description}</p>
                <button type="button" className="feature-link" onClick={() => {
                  const workspace = workspaces.find(w => w.role === role);
                  if (workspace) { setSelected(workspace); setDestination(target); }
                  document.getElementById('personnel-access')?.scrollIntoView({ behavior: 'smooth' });
                }}>Explore feature <ArrowUpRight size={16}/></button>
              </div>
            </article>
          ))}
        </div>
        </div>
      </section>
      <SafetyBridge/>
      <section className="workflow-section" id="workflows">
        <div className="workflow-title"><span>BUILT AROUND YOUR ROLE</span><h2>One campus.<br/>A connected response.</h2><p>Dedicated tools for security teams, responders and campus administrators.</p></div>
        <div className="workflow-cards">
          {workspaces.filter(workspace => ['officer', 'qrt', 'admin'].includes(workspace.role)).map((workspace, index) => {
            const Icon = workspace.icon;
            return <motion.a initial={{ y: reduceMotion ? 0 : 160, opacity: reduceMotion ? 1 : 0, rotate: reduceMotion ? 0 : (index - 1) * 18 }} whileInView={{ y: 0, opacity: 1, rotate: reduceMotion ? 0 : [-7, 4, 8][index] }} viewport={{ amount: .15 }} transition={{ duration: .85, delay: index * .13, ease: [.22, 1, .36, 1] }} whileHover={reduceMotion ? undefined : { y: -14, rotate: 0, scale: 1.025 }} className={'workflow-card workflow-card-' + index} href="#personnel-access" key={workspace.role} onClick={() => { setSelected(workspace); setDestination(undefined); }}>
              <Icon size={38}/><span>0{index + 1}</span><h3>{workspace.title}</h3><p>{workspace.description}</p><strong>Explore workspace <ArrowUpRight size={16}/></strong>
            </motion.a>;
          })}
        </div>
      </section>
      <main className="gateway-layout" id="personnel-access">
        <section className="gateway-form">
          <div className="eyebrow"><span className="eyebrow-line"/> Personnel access</div>
          <h2>Choose your workspace</h2>
          <p className="gateway-intro">Select your assigned workspace to open the Suraksha personnel dashboard.</p>
          <div className="workspace-label">Available workspaces</div>
          <div className="workspace-options" role="radiogroup" aria-label="Personnel workspace">
            {workspaces.map(w => {
              const Icon = w.icon;
              const active = selected.role === w.role;
              return <button type="button" role="radio" aria-checked={active} className={'workspace-option' + (active ? ' selected' : '')} key={w.role} onClick={() => { setSelected(w); setDestination(undefined); }}>
                <span className="workspace-icon"><Icon size={21}/></span>
                <span className="workspace-copy"><strong>{w.title}</strong><small>{w.description}</small></span>
                <span className="radio-indicator"/>
              </button>;
            })}
          </div>
          {destination && <p className="selected-feature-note">Selected feature: {features.find(f => f.destination === destination)?.title}</p>}
          <form className="staff-login-form" onSubmit={signIn}>
            <label htmlFor="staff-id">Staff ID</label><input id="staff-id" autoComplete="username" required value={staffId} onChange={event => setStaffId(event.target.value)}/>
            <label htmlFor="staff-password">Password</label><input id="staff-password" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)}/>
            {loginError && <p role="alert">{loginError}</p>}
            <button className="primary-action" disabled={signingIn}>{signingIn ? 'Signing in…' : 'Sign in'} <ArrowRight size={18}/></button>
          </form>
          <p className="demo-note"><LockKeyhole size={15}/> Use the staff account issued by your administrator.</p>
        </section>
        <aside className="access-info">
          <span className="access-info-icon"><ShieldCheck size={28}/></span>
          <h3>Personnel workspace</h3>
          <p>Choose your assigned role and sign in with your staff credentials.</p>
          <div className="connection-status"><span className={online ? 'status-dot online' : 'status-dot'}/>{online === null ? 'Checking connection' : online ? 'Backend connected' : 'Backend offline'}</div>
        </aside>
      </main>
      <section className="faq-section" id="faq">
        <h2>A little more clarity.</h2><p>Before you enter the workspace.</p>
        <div className="faq-list">
          {[
            ['Who is this website for?', 'The web workspace is designed for security personnel, responders and campus administrators.'],
            ['What can security personnel do?', 'Review incoming incident reports, coordinate response assignments and follow community safety concerns.'],
            ['How do I get staff access?', 'Ask your campus administrator to issue a staff account for your assigned role.'],
          ].map(([question, answer], index) => <div className={'animated-faq' + (openFaq === index ? ' expanded' : '')} key={question}>
            <button type="button" aria-expanded={openFaq === index} aria-controls={'faq-answer-' + index} onClick={() => setOpenFaq(openFaq === index ? null : index)}><span aria-hidden="true">{openFaq === index ? '−' : '+'}</span>{question}</button>
            <motion.div id={'faq-answer-' + index} initial={false} animate={{ height: openFaq === index ? 'auto' : 0, opacity: openFaq === index ? 1 : 0 }} transition={{ duration: reduceMotion ? 0 : .35 }} style={{ overflow: 'hidden' }} inert={openFaq !== index}><p>{answer}</p></motion.div>
          </div>)}
        </div>
      </section>
      <footer className="studio-footer">
        <div className="footer-brand"><SurakshaMark size={34}/><strong>Suraksha</strong><p>Campus safety.<br/>Connected.</p></div>
        <div className="footer-links"><div><a href="#features">How it works</a><a href="#workflows">Workspaces</a><a href="#faq">Questions</a></div><a className="nav-action" href="#personnel-access">Personnel access <ArrowUpRight size={15}/></a><small>Suraksha · Campus safety operations</small></div>
        <div className="footer-wordmark" aria-hidden="true">suraksha.</div>
      </footer>
    </div>
  );
};
