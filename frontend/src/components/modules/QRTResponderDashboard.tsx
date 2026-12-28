import { useEffect, useState } from 'react';
import { MapPin, Radio, RefreshCw } from 'lucide-react';
import { staffRequest } from '../../api/client';
const nextStatuses: Record<string, string[]> = { assigned: ['accepted', 'rejected'], accepted: ['en_route'], en_route: ['arrived'], arrived: ['resolved'] };
const labels: Record<string, string> = { assigned: 'Assigned', accepted: 'Accepted', rejected: 'Rejected', en_route: 'En route', arrived: 'Arrived', resolved: 'Resolved' };
export function QRTResponderDashboard() {
  const [assignments, setAssignments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = async () => {
    try { const data = await staffRequest('/assignments'); setAssignments(data.assignments); setError(''); }
    catch (error) { setError(error instanceof Error ? error.message : 'Unable to load assignments'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); const timer = setInterval(load, 15000); return () => clearInterval(timer); }, []);
  const update = async (id: string, status: string) => {
    setPending(id);
    try { await staffRequest(`/assignments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); await load(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Unable to update status'); }
    finally { setPending(null); }
  };
  return <section className="qrt-workspace">
    <div className="qrt-toolbar"><h2><Radio size={22}/> My emergency assignments</h2><button onClick={load} aria-label="Refresh assignments"><RefreshCw size={18}/></button></div>
    {error && <p role="alert" className="qrt-error">{error}</p>}
    {loading && <p role="status">Loading assignments…</p>}
    {!loading && !error && !assignments.length && <div className="loading-surface"><h3>No assignments yet</h3><p>New emergencies assigned to your account will appear here.</p></div>}
    {assignments.map(assignment => <article key={assignment.id} className="qrt-assignment">
      <header><span className="qrt-status" aria-live="polite">{labels[assignment.status]}</span><small>{assignment.emergency_id}</small></header>
      <h3><MapPin size={20}/>{assignment.emergency.location_name}</h3>
      <p>{assignment.emergency.category}</p>
      <h4>Agnes proposed rescue route</h4><p>Review campus conditions before following these route estimates.</p>
      <ol className="qrt-route">{assignment.route.waypoints?.map((point: any) => <li key={point.step}><strong>{point.name}</strong><p>{point.action}</p></li>)}</ol>
      <div className="qrt-actions">{(nextStatuses[assignment.status] || []).map(status => <button key={status} disabled={pending === assignment.id} onClick={() => update(assignment.id, status)}>{status === 'rejected' ? 'Reject assignment' : `Mark ${labels[status].toLowerCase()}`}</button>)}</div>
      <details><summary>Response history</summary><ol>{assignment.history.map((event: any, index: number) => <li key={index}>{labels[event.status]} · {new Date(event.at).toLocaleString()}</li>)}</ol></details>
    </article>)}
  </section>;
}
