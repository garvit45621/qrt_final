import { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, MapPin, Navigation, Radio, RefreshCw } from 'lucide-react';
import { apiAcknowledgeSOS, apiFetchActiveSOSAlerts, apiResolveSOS, staffRequest } from '../../api/client';
import { useDialogFocus } from '../motion/useDialogFocus';
const nextStatuses: Record<string, string[]> = { assigned: ['accepted', 'rejected'], accepted: ['en_route'], en_route: ['arrived'], arrived: ['resolved'] };
const labels: Record<string, string> = { assigned: 'Assigned', accepted: 'Accepted', rejected: 'Rejected', en_route: 'En route', arrived: 'Arrived', resolved: 'Resolved' };
const sosStatusLabels: Record<string, string> = {
  ACTIVE_DISPATCH: 'Pending Security Review',
  ACKNOWLEDGED: 'Security Acknowledged (ACKNOWLEDGED)',
  RESPONDER_ON_THE_WAY: 'Security Dispatched · Responder On The Way (RESPONDER_ON_THE_WAY)',
  RESOLVED: 'Resolved (RESOLVED)',
  CANCELLED: 'Cancelled',
};
export function QRTResponderDashboard() {
  const [assignments, setAssignments] = useState<any[]>([]);
  const [liveSosAlerts, setLiveSosAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [livePopupSos, setLivePopupSos] = useState<any | null>(null);
  const seenSosStatusRef = useRef<Map<string, string>>(new Map());
  const seenAssignmentStatusRef = useRef<Map<string, string>>(new Map());
  const initialSosLoadRef = useRef(true);
  const initialAssignmentLoadRef = useRef(true);
  const livePopupPanel = useRef<HTMLDivElement>(null);
  useDialogFocus(!!livePopupSos, livePopupPanel, () => setLivePopupSos(null));

  const load = async () => {
    try {
      const data = await staffRequest('/assignments');
      const list = Array.isArray(data.assignments) ? data.assignments : [];
      setAssignments(list);
      setError('');
      if (initialAssignmentLoadRef.current) {
        initialAssignmentLoadRef.current = false;
        list.forEach((a: any) => seenAssignmentStatusRef.current.set(a.id, `${a.status}:${a.sos_status || ''}`));
      } else {
        const changed = list.find((a: any) => seenAssignmentStatusRef.current.get(a.id) !== `${a.status}:${a.sos_status || ''}`);
        list.forEach((a: any) => seenAssignmentStatusRef.current.set(a.id, `${a.status}:${a.sos_status || ''}`));
        if (changed) {
          setLivePopupSos({
            id: changed.emergency_id,
            user_name: changed.emergency?.user_name || 'Student',
            user_id: changed.emergency?.user_id || 'Assigned SOS',
            location_name: changed.emergency?.location_name,
            latitude: changed.emergency?.latitude,
            longitude: changed.emergency?.longitude,
            help_origin_location: changed.emergency?.help_origin_location || changed.route?.waypoints?.[0]?.name || 'QRT Command Base',
            transit_distance: changed.emergency?.transit_distance || 'Dispatched to your unit',
            status: changed.sos_status || (changed.status === 'resolved' ? 'RESOLVED' : 'RESPONDER_ON_THE_WAY'),
            created_at: changed.created_at,
          });
        }
      }
    }
    catch (error) { setError(error instanceof Error ? error.message : 'Unable to load assignments'); }
    finally { setLoading(false); }
  };
  const pollLiveSos = async () => {
    const activeAlerts = await apiFetchActiveSOSAlerts();
    if (!Array.isArray(activeAlerts)) return;
    const unresolved = activeAlerts.filter((alert: any) => alert.status !== 'RESOLVED' && alert.status !== 'CANCELLED');
    setLiveSosAlerts(unresolved);
    if (initialSosLoadRef.current) {
      initialSosLoadRef.current = false;
      unresolved.forEach((alert: any) => seenSosStatusRef.current.set(alert.id, alert.status || 'ACTIVE_DISPATCH'));
      return;
    }
    if (!unresolved.length) return;
    const changed = unresolved.find((alert: any) => seenSosStatusRef.current.get(alert.id) !== (alert.status || 'ACTIVE_DISPATCH'));
    unresolved.forEach((alert: any) => seenSosStatusRef.current.set(alert.id, alert.status || 'ACTIVE_DISPATCH'));
    if (changed) {
      setLivePopupSos(changed);
    }
  };
  const acknowledgeLiveSos = async (id: string) => {
    await apiAcknowledgeSOS(id);
    setLivePopupSos(null);
  };
  const resolveLiveSos = async (id: string) => {
    await apiResolveSOS(id);
    setLiveSosAlerts((prev) => prev.filter((alert) => alert.id !== id));
    setLivePopupSos(null);
    void load();
  };
  useEffect(() => {
    void load();
    void pollLiveSos();
    const assignmentTimer = setInterval(load, 3000);
    const sosTimer = setInterval(pollLiveSos, 3000);
    return () => { clearInterval(assignmentTimer); clearInterval(sosTimer); };
  }, []);
  const update = async (id: string, status: string) => {
    setPending(id);
    try { await staffRequest(`/assignments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); await load(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Unable to update status'); }
    finally { setPending(null); }
  };
  return <section className="qrt-workspace">
    {liveSosAlerts.length > 0 && (
      <div className="mb-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold text-espresso-900">
            <Radio size={20} className="text-crimson-600 animate-pulse" /> Unresolved SOS alerts
          </h2>
          <span className="text-xs font-semibold text-espresso-500">Awaiting resolution confirmation</span>
        </div>
        {liveSosAlerts.map((alert) => (
          <article key={alert.id} className="p-4 rounded-2xl bg-white border border-sand-300 shadow-warm-sm space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-terracotta-600">{alert.id}</span>
                <strong className="text-sm text-espresso-900">{alert.user_name || 'Student'} ({alert.user_id || 'Unknown'})</strong>
              </div>
              <span className="text-xs text-espresso-500">{alert.created_at ? new Date(alert.created_at).toLocaleTimeString() : 'Just now'}</span>
            </div>
            <p className="text-xs text-espresso-700 flex items-center gap-1.5">
              <MapPin size={14} className="text-crimson-500 shrink-0" /> {alert.location_name || `${alert.latitude}, ${alert.longitude}`}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full font-bold bg-sand-100 text-espresso-900 border border-sand-300">
                Security Status: {sosStatusLabels[alert.status] || alert.status || 'ACTIVE_DISPATCH'}
              </span>
              <span className={`px-2.5 py-1 rounded-full font-bold ${alert.status === 'RESOLVED' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-crimson-100 text-crimson-800 border border-crimson-200'}`}>
                {alert.status === 'RESOLVED' ? 'Resolved' : 'Not Resolved · No App Confirmation'}
              </span>
            </div>
          </article>
        ))}
      </div>
    )}
    <div className="qrt-toolbar"><h2><Radio size={22}/> My emergency assignments</h2><button onClick={load} aria-label="Refresh assignments"><RefreshCw size={18}/></button></div>
    {error && <p role="alert" className="qrt-error">{error}</p>}
    {loading && <p role="status">Loading assignments…</p>}
    {!loading && !error && !assignments.length && <div className="loading-surface"><h3>No assignments yet</h3><p>New emergencies assigned to your account will appear here.</p></div>}
    {assignments.map(assignment => <article key={assignment.id} className="qrt-assignment">
      <header><span className="qrt-status" aria-live="polite">{labels[assignment.status]}</span><small>{assignment.emergency_id}</small></header>
      <h3><MapPin size={20}/>{assignment.emergency.location_name}</h3>
      <p>{assignment.emergency.category}{assignment.emergency.user_name ? ` · ${assignment.emergency.user_name} (${assignment.emergency.user_id || 'Student'})` : ''}</p>
      <div className="flex flex-wrap items-center gap-2 my-3 text-xs">
        <span className="px-2.5 py-1 rounded-full font-bold bg-sand-100 text-espresso-900 border border-sand-300">
          Security Status: {sosStatusLabels[assignment.sos_status] || assignment.sos_status || 'ACTIVE_DISPATCH'}
        </span>
        <span className={`px-2.5 py-1 rounded-full font-bold ${assignment.sos_resolved || assignment.status === 'resolved' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-crimson-100 text-crimson-800 border border-crimson-200'}`}>
          {assignment.sos_resolved || assignment.status === 'resolved' ? 'Resolved' : 'Not Resolved'}
        </span>
      </div>
      <h4>Agnes proposed rescue route</h4><p>Review campus conditions before following these route estimates.</p>
      <ol className="qrt-route">{assignment.route.waypoints?.map((point: any) => <li key={point.step}><strong>{point.name}</strong><p>{point.action}</p></li>)}</ol>
      <div className="qrt-actions">{(nextStatuses[assignment.status] || []).map(status => <button key={status} disabled={pending === assignment.id} onClick={() => update(assignment.id, status)}>{status === 'rejected' ? 'Reject assignment' : `Mark ${labels[status].toLowerCase()}`}</button>)}</div>
      <details><summary>Response history</summary><ol>{assignment.history.map((event: any, index: number) => <li key={index}>{labels[event.status]} · {new Date(event.at).toLocaleString()}</li>)}</ol></details>
    </article>)}
    {livePopupSos && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-espresso-900/70 backdrop-blur-sm">
        <div ref={livePopupPanel} role="dialog" aria-modal="true" aria-label="Live SOS Distress Alert" tabIndex={-1} className="workspace-dialog bg-white rounded-3xl max-w-lg w-full p-6 border-2 border-crimson-500 shadow-warm-lg space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-sand-200 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-crimson-600 text-white text-[10px] font-extrabold uppercase tracking-wider">
                  <Radio className="w-3 h-3 animate-pulse" /> Live SOS Pop-up
                </span>
                <span className="font-mono text-xs font-bold text-terracotta-600">{livePopupSos.id}</span>
              </div>
              <h3 className="font-serif text-xl font-bold text-espresso-900">Active SOS Distress Signal - {livePopupSos.user_name || 'Student'}</h3>
              <p className="text-xs text-espresso-500">ID: {livePopupSos.user_id || 'Unknown'} · {livePopupSos.created_at ? new Date(livePopupSos.created_at).toLocaleTimeString() : 'Just now'}</p>
            </div>
            <button aria-label="Dismiss live SOS pop-up" onClick={() => setLivePopupSos(null)} className="text-espresso-400 hover:text-espresso-900 font-bold">✕</button>
          </div>
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-2xl bg-crimson-50 border border-crimson-200 space-y-1">
              <span className="text-[11px] font-bold uppercase text-crimson-700 flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> Distress Target Location</span>
              <p className="font-semibold text-espresso-900">{livePopupSos.location_name || `${livePopupSos.latitude}, ${livePopupSos.longitude}`}</p>
            </div>
            <div className="p-3 rounded-2xl bg-sand-50 border border-sand-200 space-y-1">
              <span className="text-[11px] font-bold uppercase text-emerald-700 flex items-center gap-1.5"><Navigation className="w-3.5 h-3.5" /> Help Origin & Transit</span>
              <p className="font-semibold text-espresso-900">{livePopupSos.help_origin_location || 'QRT Command Base'}</p>
              <p className="text-espresso-600 font-mono">Transit: {livePopupSos.transit_distance || `ETA ${livePopupSos.eta_seconds || 90}s`}</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="px-2.5 py-1 rounded-full font-bold bg-sand-100 text-espresso-900 border border-sand-300">
                Security: {sosStatusLabels[livePopupSos.status] || livePopupSos.status || 'ACTIVE_DISPATCH'}
              </span>
              <span className={`px-2.5 py-1 rounded-full font-bold ${livePopupSos.status === 'RESOLVED' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-crimson-100 text-crimson-800 border border-crimson-200'}`}>
                {livePopupSos.status === 'RESOLVED' ? 'Resolved' : 'Not Resolved'}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button onClick={() => acknowledgeLiveSos(livePopupSos.id)} className="px-4 py-3 bg-espresso-900 hover:bg-espresso-800 text-white font-bold rounded-2xl text-xs transition-colors flex items-center justify-center gap-1.5 shadow-warm-md">
              <Check className="w-4 h-4" /> Accept / Acknowledge
            </button>
            <button onClick={() => resolveLiveSos(livePopupSos.id)} className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl text-xs transition-colors flex items-center justify-center gap-1.5 shadow-warm-md">
              <CheckCircle2 className="w-4 h-4" /> Mark Resolved
            </button>
            <button onClick={() => setLivePopupSos(null)} className="px-4 py-3 bg-sand-100 hover:bg-sand-200 text-espresso-800 font-bold rounded-2xl text-xs transition-colors border border-sand-300">
              Dismiss
            </button>
          </div>
        </div>
      </div>
    )}
  </section>;
}
