import {OperationsAdmin} from './CampusOperations';
import { useEffect, useState } from 'react';
import { ArrowRight, MapPin, ShieldCheck, Users, UserRoundCheck } from 'lucide-react';
import { staffRequest } from '../../api/client';

type Overview = { collegeName: string; total: number; pending: number; active: number; responders: number };

export function SystemAdminHome({ onOpenStaff }: { onOpenStaff: () => void }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let mounted = true;
    staffRequest('/staff/overview').then(result => { if (mounted) setOverview(result); }).catch(reason => { if (mounted) setError((reason as Error).message); });
    return () => { mounted = false; };
  }, []);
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
    <OperationsAdmin/>
  </div>;
}
