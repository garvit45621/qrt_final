import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, RefreshCw, Route, ShieldCheck, Users } from 'lucide-react';
import { apiResolveSOS, staffRequest } from '../../api/client';

const nextStatuses: Record<string, string[]> = { assigned: ['accepted', 'rejected'], accepted: ['en_route'], en_route: ['arrived'], arrived: ['resolved'] };
const labels: Record<string, string> = { assigned: 'Assigned', accepted: 'Accepted', rejected: 'Rejected', en_route: 'En route', arrived: 'Arrived', resolved: 'Resolved' };

function isLiveGps(updatedAt?: string | null) {
  if (!updatedAt) return false;
  const t = Date.parse(String(updatedAt).includes('T') ? String(updatedAt) : String(updatedAt).replace(' ', 'T') + 'Z');
  return Number.isFinite(t) && Date.now() - t < 45000;
}

export function QRTAgnesRescuePlan({ initialSosId }: { initialSosId?: string | null }) {
  const [assignments, setAssignments] = useState<any[]>([]);
  const [selectedSosId, setSelectedSosId] = useState<string | null>(initialSosId || null);
  const [plan, setPlan] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [planLoading, setPlanLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [noteStatus, setNoteStatus] = useState('');

  const loadAssignments = async () => {
    try {
      const data = await staffRequest('/assignments');
      const list = Array.isArray(data.assignments) ? data.assignments : [];
      const activeList = list.filter((a: any) => !a.sos_resolved && a.status !== 'resolved' && a.status !== 'rejected');
      setAssignments(activeList);
      setSelectedSosId((prev) => {
        if (initialSosId && activeList.some((a: any) => a.emergency_id === initialSosId)) return initialSosId;
        if (prev && activeList.some((a: any) => a.emergency_id === prev)) return prev;
        return activeList[0]?.emergency_id || null;
      });
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assigned SOS.');
    } finally {
      setLoading(false);
    }
  };

  const loadPlan = async (sosId: string) => {
    setPlanLoading(true);
    setError('');
    try {
      const res = await staffRequest('/agnes/rescue-plan', {
        method: 'POST',
        body: JSON.stringify({ sosId }),
      });
      setPlan(res?.plan || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Agnes rescue plan right now.');
      setPlan(null);
    } finally {
      setPlanLoading(false);
    }
  };

  useEffect(() => {
    void loadAssignments();
  }, [initialSosId]);

  useEffect(() => {
    if (selectedSosId) {
      void loadPlan(selectedSosId);
    } else {
      setPlan(null);
    }
  }, [selectedSosId]);

  const activeAssignment = assignments.find((a) => a.emergency_id === selectedSosId) || null;

  const updateStatus = async (status: string) => {
    if (!activeAssignment) return;
    setPending(true);
    try {
      await staffRequest(`/assignments/${activeAssignment.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadAssignments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status');
    } finally {
      setPending(false);
    }
  };

  const resolveSos = async () => {
    if (!selectedSosId) return;
    setPending(true);
    try {
      const res = await apiResolveSOS(selectedSosId);
      if (!res?.success) {
        setError(res?.error || 'Unable to resolve SOS.');
        return;
      }
      await loadAssignments();
    } finally {
      setPending(false);
    }
  };

  const saveNote = async () => {
    if (!selectedSosId || !note.trim()) return;
    try {
      await staffRequest(`/sos/${selectedSosId}/events`, {
        method: 'POST',
        body: JSON.stringify({ action: 'note', note: note.trim() }),
      });
      setNote('');
      setNoteStatus('Note saved');
      setTimeout(() => setNoteStatus(''), 2500);
    } catch (err) {
      setNoteStatus(err instanceof Error ? err.message : 'Could not save note');
    }
  };

  if (loading) {
    return (
      <section className="qrt-workspace">
        <div className="loading-surface"><p role="status">Loading your Agnes Rescue Plan…</p></div>
      </section>
    );
  }

  if (!assignments.length) {
    return (
      <section className="qrt-workspace">
        <div className="loading-surface space-y-2">
          <h3>No active SOS assigned to you</h3>
          <p>As soon as Security dispatches an SOS to your QRT unit, your Agnes Rescue Plan and safest campus route will appear here.</p>
          <button type="button" onClick={() => void loadAssignments()} className="secondary-action mt-2">
            <RefreshCw size={14} /> Check for new assignments
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="qrt-workspace space-y-5" aria-label="Agnes Rescue Plan">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-sand-300 shadow-warm-sm">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-espresso-900">
            <Route size={20} className="text-terracotta-600" /> Agnes Rescue Plan
          </h2>
          {assignments.length > 1 ? (
            <select
              aria-label="Select assigned SOS"
              value={selectedSosId || ''}
              onChange={(e) => setSelectedSosId(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-sand-300 bg-sand-50 text-xs font-bold text-espresso-900"
            >
              {assignments.map((a) => (
                <option key={a.id} value={a.emergency_id}>
                  {a.emergency_id} · {a.emergency?.user_name || 'Student'}
                </option>
              ))}
            </select>
          ) : (
            <span className="font-mono text-xs font-bold text-terracotta-600">
              {selectedSosId}
              {activeAssignment?.emergency?.user_name ? ` · ${activeAssignment.emergency.user_name}` : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {plan?.generatedAt && (
            <span className="text-xs text-espresso-500 flex items-center gap-1">
              <Clock size={13} /> Updated {new Date(plan.generatedAt).toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={() => selectedSosId && void loadPlan(selectedSosId)}
            disabled={planLoading}
            className="px-3 py-1.5 rounded-xl border border-sand-300 bg-white hover:bg-sand-50 text-xs font-bold text-espresso-900 inline-flex items-center gap-1.5"
          >
            <RefreshCw size={13} className={planLoading ? 'animate-spin' : ''} /> Refresh Route
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-2xl bg-crimson-50 border border-crimson-200 text-sm text-crimson-800 font-semibold">
          {error}
        </div>
      )}

      {planLoading && (
        <div className="p-6 rounded-2xl bg-white border border-sand-300 text-sm text-espresso-700 font-medium">
          Finding the safest, brightest route for you…
        </div>
      )}

      {plan && !planLoading && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-sand-300 shadow-warm-sm space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-espresso-600">Where the person is</span>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${isLiveGps(plan.location?.updatedAt) ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {isLiveGps(plan.location?.updatedAt) ? 'Live GPS' : 'Last Known GPS'}
                </span>
              </div>
              <p className="text-base font-bold text-espresso-900">{plan.location?.name || 'Campus'}</p>
              {plan.location?.latitude != null && plan.location?.longitude != null && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="font-mono text-xs text-espresso-600">
                    {Number(plan.location.latitude).toFixed(5)}, {Number(plan.location.longitude).toFixed(5)}
                    {plan.location.accuracy != null ? ` (±${Math.round(plan.location.accuracy)}m)` : ''}
                  </span>
                  <a
                    href={`https://maps.google.com/?q=${plan.location.latitude},${plan.location.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-terracotta-600 text-white font-bold text-xs hover:bg-terracotta-700"
                  >
                    Open in Google Maps <ExternalLink size={12} />
                  </a>
                </div>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-white border border-sand-300 shadow-warm-sm space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-espresso-600">Distance &amp; Time</span>
              <p className="text-xl font-bold text-espresso-900">
                {Math.round(plan.distanceMeters || 200)} m away · ~{Math.max(1, Math.round((plan.etaSeconds || 60) / 60))} min
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                  <ShieldCheck size={13} /> Route Safety: {Math.round(plan.safetyScore || 88)}/100
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sand-100 text-espresso-800 font-semibold">
                  <Users size={13} /> {plan.availableResponders?.length ?? 0} other QRT units free
                </span>
              </div>
            </div>
          </div>

          {Array.isArray(plan.waypoints) && plan.waypoints.length > 0 && (
            <div className="p-5 rounded-2xl bg-white border border-sand-300 shadow-warm-sm space-y-3">
              <h3 className="text-base font-bold text-espresso-900">Step-by-step safe route</h3>
              <ol className="list-decimal list-inside space-y-2 text-sm text-espresso-800">
                {plan.waypoints.map((wp: any, idx: number) => (
                  <li key={idx}>
                    <strong>{wp.name}</strong> — {wp.action}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {Array.isArray(plan.hazardsToAvoid) && plan.hazardsToAvoid.length > 0 && (
            <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
              <h3 className="text-sm font-bold text-amber-900 flex items-center gap-2">
                <AlertTriangle size={16} className="text-amber-600" /> Dark areas to avoid on the way
              </h3>
              <ul className="list-disc list-inside text-xs text-amber-900 space-y-1">
                {plan.hazardsToAvoid.map((h: any, idx: number) => (
                  <li key={idx}>
                    <strong>{h.title}</strong> ({h.location}) — {h.severity} risk
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="p-5 rounded-2xl bg-white border border-sand-300 shadow-warm-sm space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Add a quick update note (optional)…"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-sand-300 bg-white text-xs text-espresso-900"
              />
              <button
                type="button"
                onClick={() => void saveNote()}
                className="px-4 py-2 rounded-xl bg-espresso-900 text-white font-bold text-xs hover:bg-espresso-800"
              >
                Save Note
              </button>
              {noteStatus && <span className="text-xs font-semibold text-emerald-700">{noteStatus}</span>}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-sand-200">
              {activeAssignment &&
                (nextStatuses[activeAssignment.status] || []).map((status) => (
                  <button
                    key={status}
                    type="button"
                    disabled={pending}
                    onClick={() => void updateStatus(status)}
                    className="px-4 py-2 rounded-xl border border-sand-300 bg-sand-50 hover:bg-sand-100 text-espresso-900 font-bold text-xs"
                  >
                    {status === 'rejected' ? 'Reject assignment' : `Mark ${labels[status].toLowerCase()}`}
                  </button>
                ))}
              <button
                type="button"
                disabled={pending}
                onClick={() => void resolveSos()}
                className="ml-auto px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5"
              >
                <CheckCircle2 size={14} /> Mark Resolved
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
