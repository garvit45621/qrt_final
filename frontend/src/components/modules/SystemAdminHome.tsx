import { useEffect, useState } from 'react';
import { ArrowRight, MapPin, ShieldCheck, Users, UserRoundCheck } from 'lucide-react';
import { staffRequest } from '../../api/client';

type Overview = { collegeName: string; total: number; pending: number; active: number; responders: number };
const bmsCollege = 'bms institute of technology and management';

export function SystemAdminHome({ onOpenStaff }: { onOpenStaff: () => void }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let mounted = true;
    staffRequest('/staff/overview').then(result => { if (mounted) setOverview(result); }).catch(reason => { if (mounted) setError((reason as Error).message); });
    return () => { mounted = false; };
  }, []);
  const hasBmsMap = overview?.collegeName.trim().toLowerCase() === bmsCollege;
  return <div className="admin-home">
    {error && <p className="account-error" role="alert">{error}</p>}
    <section className="admin-home-intro">
      <div><span className="eyebrow"><span className="eyebrow-line"/> SYSTEM ADMIN</span><h2>{overview ? overview.collegeName : 'Your college'}</h2><p>Manage your campus team and review access requests from one place.</p></div>
      <button className="primary-action" type="button" onClick={onOpenStaff}>Manage staff <ArrowRight size={18}/></button>
    </section>
    <div className="admin-home-stats" aria-label="College staff overview">
      <div><Users size={22}/><strong>{overview?.total ?? '—'}</strong><span>Accounts</span></div>
      <div><UserRoundCheck size={22}/><strong>{overview?.active ?? '—'}</strong><span>Active staff</span></div>
      <div><ShieldCheck size={22}/><strong>{overview?.pending ?? '—'}</strong><span>Awaiting approval</span></div>
    </div>
    <section className="admin-home-map" aria-labelledby="campus-map-title">
      <div className="admin-home-map-heading"><div><span className="eyebrow"><span className="eyebrow-line"/> CAMPUS LOCATION</span><h3 id="campus-map-title">College map</h3></div><MapPin size={23}/></div>
      {hasBmsMap ? <><iframe title="Map showing BMS Institute of Technology and Management in Yelahanka" loading="lazy" referrerPolicy="no-referrer" src="https://www.openstreetmap.org/export/embed.html?bbox=77.5655%2C13.1315%2C77.5705%2C13.1365&amp;layer=mapnik&amp;marker=13.1339%2C77.56802"/><p>Campus location in Yelahanka, Bengaluru. Building and emergency markers require a verified campus plan.</p></> : <div className="admin-home-map-empty"><MapPin size={36}/><p>{overview ? `A verified map has not been configured for ${overview.collegeName}.` : 'Loading your college map…'}</p></div>}
    </section>
  </div>;
}
