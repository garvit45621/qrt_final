import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { openTrackingSocket, staffRequest } from '../../api/client';

function parseTriage(raw: any): { level: string; score: number; directive: string } | null {
  if (!raw) return null;
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const p = JSON.parse(raw);
      return { level: p.threat_level || 'HIGH', score: Number(p.ai_score) || 82, directive: p.directive || '' };
    } catch {}
  }
  const str = String(raw);
  const level = str.includes('CODE_RED_CRITICAL') ? 'CODE_RED_CRITICAL' : str.includes('HIGH') ? 'HIGH' : str.includes('LOW') ? 'LOW' : 'ELEVATED';
  return { level, score: level === 'CODE_RED_CRITICAL' ? 96 : level === 'HIGH' ? 82 : level === 'LOW' ? 40 : 64, directive: str.replace(/^[A-Z_]+\s*—\s*/, '') };
}

const stamp = (s: string) => Date.parse(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
const fixed = (p: any) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude);
const point = (p: any) => L.latLng(p.latitude, p.longitude);
const stale = (p: any) => p.updated && Date.now() - stamp(p.updated) > 30000;
export function CampusMap({
  items,
  select,
  selectedId,
  onAssignUnit,
  canAssign,
}: {
  items: any[];
  select: (id: string) => void;
  selectedId?: string;
  onAssignUnit?: (unitId: string) => void;
  canAssign?: boolean;
}) {
  const div = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null);
  const markers = useRef<Map<string, L.Marker>>(new Map());
  const assignRef = useRef(onAssignUnit);
  assignRef.current = onAssignUnit;
  const canAssignRef = useRef(canAssign);
  canAssignRef.current = canAssign;
  const [error, warn] = useState(false);
  const pins = items.filter(fixed);
  useEffect(() => {
    if (!div.current || !pins.length) return;
    const view = L.map(div.current);
    map.current = view;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
    })
      .on('tileerror', () => warn(true))
      .on('tileload', () => warn(false))
      .addTo(view);
    view.fitBounds(L.latLngBounds(pins.map(point)), { maxZoom: 17, padding: [30, 30] });
    return () => {
      view.remove();
      map.current = null;
      markers.current.clear();
    };
  }, [!!pins.length]);
  useEffect(() => {
    if (!map.current) return;
    const seen = new Set<string>();
    for (const p of pins) {
      seen.add(p.id);
      const name = p.title || p.user_name || p.id;
      const label = document.createElement('span');
      label.textContent = name;
      const old = markers.current.get(p.id);
      const iconOpts = p.unit
        ? {
            className: 'sos-map-pin unit',
            html: String(p.id).replace('QRT-UNIT-', 'Q'),
            iconSize: [28, 22] as [number, number],
          }
        : {
            className: 'sos-map-pin' + (stale(p) ? ' stale' : ''),
            iconSize: [21, 21] as [number, number],
          };
      const buildUnitPopup = (unit: any) => {
        const box = document.createElement('div');
        box.style.minWidth = '170px';
        box.style.fontFamily = 'inherit';
        const title = document.createElement('strong');
        title.textContent = `${unit.title || unit.id} (${unit.id})`;
        title.style.display = 'block';
        title.style.fontSize = '12px';
        title.style.marginBottom = '4px';
        const state = document.createElement('div');
        state.textContent = unit.busy ? 'Status: Busy' : 'Status: Available';
        state.style.fontSize = '11px';
        state.style.marginBottom = '6px';
        box.append(title, state);
        if (!unit.busy) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = 'Assign';
          btn.style.cssText = 'width:100%;padding:6px 10px;border:none;border-radius:8px;background:#e05a2b;color:#fff;font-weight:700;font-size:12px;cursor:pointer;';
          btn.onclick = (ev) => {
            ev.stopPropagation();
            assignRef.current?.(unit.id);
            map.current?.closePopup();
          };
          box.append(btn);
        }
        return box;
      };
      if (old) {
        old.setLatLng(point(p));
        old.setTooltipContent(label);
        old.setIcon(L.divIcon(iconOpts));
        if (p.unit && !old.isPopupOpen()) old.setPopupContent(buildUnitPopup(p));
        continue;
      }
      const marker = L.marker(point(p), {
        title: name,
        alt: name,
        icon: L.divIcon(iconOpts),
      })
        .bindTooltip(label)
        .on('click', () => select(p.id))
        .addTo(map.current);
      if (p.unit) marker.bindPopup(buildUnitPopup(p));
      markers.current.set(p.id, marker);
    }
    for (const [key, marker] of markers.current) if (!seen.has(key)) { marker.remove(); markers.current.delete(key); }
  }, [items]);
  useEffect(() => {
    const selected = pins.find(p => p.id === selectedId);
    if (selected && map.current) map.current.panTo(point(selected), { animate: true });
  }, [selectedId, items]);
  return pins.length ? (
    <>
      <div ref={div} aria-label="Campus locations" role="region" />
      {error && <p role="status">Some map tiles are unavailable. Use the list below.</p>}
    </>
  ) : (
    <p>No GPS points available for this selection.</p>
  );
}
export function DispatchMap() {
  const [rows, set] = useState<any[]>([]),
    [units, roster] = useState<any[]>([]),
    [id, pick] = useState(''),
    [query, search] = useState(''),
    [filter, choose] = useState('Active'),
    [msg, say] = useState('Loading alerts…');
  const previous = useRef<Map<string, string> | null>(null);
  const seenPopupIds = useRef<Set<string>>(new Set());
  const initialPopupLoad = useRef(true);
  const [livePopupSos, setLivePopupSos] = useState<any | null>(null);
  const [popupResponderId, setPopupResponderId] = useState('');
  const [selectedResponderId, setSelectedResponderId] = useState('');
  const [clickedUnit, setClickedUnit] = useState<any | null>(null);
  const [notice, notify] = useState('');
  const [assignments, setAssignments] = useState<any[]>([]);
  const [now, setNow] = useState(Date.now());
  async function load() {
    const [alerts, people, response] = await Promise.all([
      staffRequest('/sos/active?all=true'),
      staffRequest('/assignments/responders'),
      staffRequest('/assignments'),
    ]);
    const updates: string[] = [];
    const next = new Map<string, string>();
    for (const item of alerts.alerts) {
      const stage = item.events.at(-1)?.action || item.status;
      next.set(item.id, stage);
      if (previous.current && previous.current.get(item.id) !== stage) updates.push(item.id + ' · ' + stage);
    }
    previous.current = next;
    if (updates.length) notify(updates.join(' / '));
    set(alerts.alerts);
    roster(people.responders);
    setAssignments(response.assignments);
    const activeList = (alerts.alerts || []).filter((r: any) => !['RESOLVED', 'CANCELLED'].includes(r.status));
    setLivePopupSos((prev: any) => (prev && !activeList.some((r: any) => r.id === prev.id) ? null : prev));
    if (initialPopupLoad.current) {
      initialPopupLoad.current = false;
      activeList.forEach((r: any) => seenPopupIds.current.add(r.id));
    } else {
      const unseen = activeList.find((r: any) => !seenPopupIds.current.has(r.id));
      activeList.forEach((r: any) => seenPopupIds.current.add(r.id));
      if (unseen) {
        pick(unseen.id);
        setLivePopupSos(unseen);
        const firstAvail = (people.responders || [])
          .filter((u: any) => !u.busy)
          .sort((a: any, b: any) => {
            const da = fixed(a.position) && fixed(unseen) ? point(a.position).distanceTo(point(unseen)) : Infinity;
            const db = fixed(b.position) && fixed(unseen) ? point(b.position).distanceTo(point(unseen)) : Infinity;
            return da - db;
          })[0];
        setPopupResponderId(firstAvail?.id || '');
      }
    }
  }
  useEffect(() => {
    const poll = () =>
      load()
        .then(() => say(''))
        .catch(() => say('Connection lost. Last received records may be outdated.'));
    void poll();
    const timer = setInterval(poll, 5000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(timer); clearInterval(clock); };
  }, []);
  useEffect(() => {
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout>;
    let stopped = false;
    const connect = () => {
      socket = openTrackingSocket(
        event => { if (event.type === 'tracking_changed') void load().catch(() => say('Connection lost. Last received records may be outdated.')); },
        connected => { if (!connected && !stopped) retry = setTimeout(connect, 3000); },
      );
    };
    connect();
    return () => { stopped = true; clearTimeout(retry); socket?.close(); };
  }, []);
  const closed = (r: any) => ['RESOLVED', 'CANCELLED'].includes(r.status);
  const visible = rows.filter(
    (r) =>
      (filter === 'Resolved'
        ? closed(r)
        : !closed(r) &&
          (filter === 'Active' ||
            (filter === 'Assigned' && r.assigned_unit) ||
            (filter === 'Stale' && stale(r)) ||
            (filter === 'Critical' && r.events.some((e: any) => e.action === 'critical')))) &&
      [r.id, r.user_id, r.location_name, r.created_at].join(' ').toLowerCase().includes(query.toLowerCase()),
  );
  const current = visible.find((r) => r.id === id) || visible[0];
  const selectedAssignment = assignments.find(a => a.emergency_id === current?.id && !['rejected', 'resolved'].includes(a.status));
  const active = rows.filter(r => !closed(r));
  const age = current?.updated ? Math.max(0, Math.floor((now - stamp(current.updated)) / 1000)) : null;
  const locationState = age === null || age > 90 ? 'Offline' : age > 30 ? 'Stale' : 'Live';
  const distance = (u: any) =>
    fixed(u.position) && fixed(current) ? point(u.position).distanceTo(point(current)) : Infinity;
  const ranked = units.filter((u) => !u.busy).sort((a, b) => distance(a) - distance(b));
  const sortedUnits = [...units].sort((a, b) => Number(a.busy) - Number(b.busy) || distance(a) - distance(b));
  const popupDistance = (u: any) =>
    fixed(u.position) && fixed(livePopupSos) ? point(u.position).distanceTo(point(livePopupSos)) : Infinity;
  const popupRanked = units.filter((u) => !u.busy).sort((a, b) => popupDistance(a) - popupDistance(b));
  useEffect(() => {
    if (livePopupSos && popupRanked[0]?.id) {
      setPopupResponderId(popupRanked[0].id);
    }
  }, [livePopupSos?.id, popupRanked[0]?.id]);
  const [feedback, report] = useState('');
  const [agnes, setAgnes] = useState<any>(null);
  const [agnesBusy, setAgnesBusy] = useState(false);
  useEffect(() => setAgnes(null), [current?.id]);
  async function getAgnes() {
    if (!current) return;
    setAgnesBusy(true);
    try {
      const result = await staffRequest('/agnes/rescue-plan', {
        method: 'POST',
        body: JSON.stringify({ sosId: current.id }),
      });
      setAgnes(result.plan);
    } catch (error) {
      report((error as Error).message);
    } finally {
      setAgnesBusy(false);
    }
  }
  async function send(path: string, body: object) {
    try {
      await staffRequest(path, { method: 'POST', body: JSON.stringify(body) });
      report('Update saved.');
      await load();
    } catch (e) {
      report((e as Error).message);
    }
  }
  return (
    <section className="safety-panel security-operations">
      <div className="security-heading"><div><h2>Live emergencies</h2><p>Choose an SOS to review and dispatch.</p></div><button onClick={() => void load()}>Refresh</button></div>
      <div className="security-summary" aria-label="Emergency summary">
        <p><strong>{active.length}</strong><span>Active SOS</span></p>
        <p><strong>{active.filter(r => r.events.some((e: any) => e.action === 'critical')).length}</strong><span>Critical</span></p>
        <p><strong>{units.filter(u => !u.busy).length}</strong><span>QRT available</span></p>
      </div>
      {notice && <p role="status">Update · {notice}</p>}
      <div className="safety-row">
        <input
          aria-label="Search alerts"
          placeholder="SOS ID, person ID, area or date"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="Filter alerts" onChange={(e) => choose(e.target.value)}>
          {['Active', 'Assigned', 'Critical', 'Stale', 'Resolved'].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </div>
      <p role="status">{msg || `${visible.length} matching SOS alerts`}</p>
      <CampusMap
        selectedId={current?.id}
        canAssign={Boolean(current && !closed(current) && !selectedAssignment)}
        onAssignUnit={(unitId) => {
          const targetSos =
            (current && !closed(current) && !selectedAssignment ? current : null) ||
            active.find((r) => !assignments.some((a) => a.emergency_id === r.id && !['rejected', 'resolved'].includes(a.status)));
          if (targetSos) {
            void send('/assignments', { emergency_id: targetSos.id, responder_id: unitId });
          } else {
            report('No unassigned active SOS to dispatch.');
          }
        }}
        items={[
          ...(current && !closed(current) ? [current] : []),
          ...units
            .filter((u) => fixed(u.position))
            .map((u) => ({ ...u.position, id: u.id, title: u.name, busy: u.busy, unit: true })),
        ]}
        select={(value) => {
          const unit = units.find((u) => u.id === value);
          if (unit) {
            setClickedUnit(unit);
            setSelectedResponderId(unit.id);
            setPopupResponderId(unit.id);
            report(`Selected on map: ${unit.name} (${unit.id})${unit.busy ? ' · Assigned' : ' · Available'}`);
          } else {
            pick(value);
          }
        }}
      />
      {sortedUnits.length > 0 && (
        <div className="safety-row" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
          {sortedUnits.map((u) => {
            const dist = distance(u);
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setClickedUnit(u);
                  setSelectedResponderId(u.id);
                  setPopupResponderId(u.id);
                  report(`Selected QRT: ${u.name} (${u.id})${u.busy ? ' · Busy' : ' · Available'}`);
                }}
                style={{
                  padding: '0.35rem 0.65rem',
                  borderRadius: '999px',
                  border: selectedResponderId === u.id ? '2px solid #165cb7' : '1px solid #d6c8b8',
                  background: u.busy ? '#f5ede2' : '#eef5ff',
                  color: '#1f1b16',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {u.id} · {isFinite(dist) ? `${Math.round(dist)}m · ` : ''}{u.busy ? 'Busy' : 'Available'}
              </button>
            );
          })}
        </div>
      )}
      {clickedUnit && current && !closed(current) && !selectedAssignment && (
        <div className="safety-row" style={{ marginTop: '0.5rem' }}>
          <span>Selected QRT: <strong>{clickedUnit.name}</strong> ({clickedUnit.id})</span>
          <button
            type="button"
            disabled={clickedUnit.busy}
            onClick={() => void send('/assignments', { emergency_id: current.id, responder_id: clickedUnit.id })}
          >
            {clickedUnit.busy ? 'QRT Busy' : `Dispatch ${clickedUnit.id} to ${current.id}`}
          </button>
        </div>
      )}
      <div className="security-layout"><div><h3>Incident queue</h3><div className="security-queue">
        {visible.map((r) => (
          <button key={r.id} aria-pressed={current === r} onClick={() => pick(r.id)}>
            <strong>{r.events.some((e: any) => e.action === 'critical') ? 'Critical · ' : ''}{r.user_name || 'Person'} · {r.id}</strong>
            <span>{r.location_name || 'Location unavailable'} · {r.status}</span>
          </button>
        ))}
        {!visible.length && <p>No SOS alerts match this filter.</p>}
      </div></div>
      {current && !closed(current) && (
        <div key={current.id} className="security-detail"><h3>{current.user_name || 'Person'} · {current.id}</h3>
          <p>{current.status} · {current.location_name || 'Location unavailable'}</p>
          <p>{!fixed(current) ? 'GPS unavailable' : locationState === 'Live' ? 'Live location' : 'Last known location'} · {age === null ? 'No fix received' : `${age} seconds since update`}</p>
          <p>{fixed(current) ? `${Number(current.latitude).toFixed(6)}, ${Number(current.longitude).toFixed(6)}` : 'GPS unavailable'} · Updated {current.updated ? new Date(stamp(current.updated)).toLocaleString() : 'Unknown'}{Number.isFinite(current.accuracy) ? ` · Accuracy ±${Math.round(current.accuracy)} m` : ''}</p>
          <p>QRT · {selectedAssignment ? `${selectedAssignment.responder_id} · ${selectedAssignment.status.replace('_', ' ')}` : 'Not assigned'}</p>
          <button type="button" disabled={agnesBusy} onClick={() => void getAgnes()}>
            {agnesBusy ? 'Getting Agnes assistance…' : 'Get Agnes assistance'}
          </button>
          {agnes && <div role="status" className="safety-panel">
            <strong>Agnes assistance for review</strong>
            <p>{agnes.guidance}</p>
            <p>{agnes.availableResponders.length} available QRT responders</p>
            <p>{agnes.nearbyReports.length ? agnes.nearbyReports.map((h: any) => h.title).join(', ') : 'No open hazard reports at this named location.'}</p>
          </div>}
          <div className="safety-row">
            {current.status === 'ACTIVE_DISPATCH' && (
              <button onClick={() => send('/sos/' + current.id + '/acknowledge', {})}>Acknowledge</button>
            )}
            <button
              onClick={() => {
                if (window.confirm('Resolve ' + current.id + ' and end tracking?'))
                  void send('/sos/' + current.id + '/resolve', {});
              }}
            >
              Resolve SOS
            </button>
            {!selectedAssignment && ranked.length > 0 && <label>Assign QRT
              <select
                aria-label="Available QRT responder"
                id="security-responder-select"
                value={ranked.some(u => u.id === selectedResponderId) ? selectedResponderId : ranked[0].id}
                onChange={(e) => setSelectedResponderId(e.target.value)}
              >
                {ranked.map(u => <option key={u.id} value={u.id}>{u.name}{isFinite(distance(u)) ? ` · ${Math.round(distance(u))} m straight-line` : ''}</option>)}
              </select>
              <button onClick={() => send('/assignments', { emergency_id: current.id, responder_id: ranked.some(u => u.id === selectedResponderId) ? selectedResponderId : ranked[0].id })}>Assign responder</button>
            </label>}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              void send('/sos/' + current.id + '/events', Object.fromEntries(data));
            }}
          >
            <label>
              Dispatch note
              <input name="note" required maxLength={1000} />
            </label>
            <div className="safety-row">
              <select name="action" aria-label="Note type">
                <option value="note">Internal note</option>
                <option value="critical">Escalate to critical</option>
              </select>
              <button>Save update</button>
            </div>
          </form>
          <details><summary>Response history</summary>{current.events.map((e: any, i: number) => <p key={i}>{e.at} UTC · {e.action} {e.note}</p>)}</details>
        </div>
      )}
      {current && closed(current) && <div className="security-detail"><h3>{current.id}</h3><p>{current.status}</p><p>Location access has ended.</p></div>}
      </div>
      <p role="status">{feedback}</p>
      {livePopupSos && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-espresso-900/70 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label="Live SOS Distress Alert" className="workspace-dialog bg-white rounded-3xl max-w-lg w-full p-6 border-2 border-crimson-500 shadow-warm-lg space-y-4">
            <div className="space-y-1 border-b border-sand-200 pb-3">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-crimson-600 text-white text-[10px] font-extrabold uppercase tracking-wider">
                Live SOS Pop-up
              </span>
              <h3 className="font-serif text-xl font-bold text-espresso-900">
                {livePopupSos.user_name || 'Student'} · {livePopupSos.id}
              </h3>
              <p className="text-xs text-espresso-500">ID: {livePopupSos.user_id || 'Unknown'} · {livePopupSos.status}</p>
            </div>
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-2xl bg-crimson-50 border border-crimson-200 space-y-1">
                <span className="text-[11px] font-bold uppercase text-crimson-700">Distress Target Location</span>
                <p className="font-semibold text-espresso-900">{livePopupSos.location_name || 'Location unavailable'}</p>
                {fixed(livePopupSos) && (
                  <p className="font-mono text-[11px] text-crimson-800">
                    Exact GPS: {Number(livePopupSos.latitude).toFixed(6)}, {Number(livePopupSos.longitude).toFixed(6)}{' '}
                    <a href={`https://maps.google.com/?q=${livePopupSos.latitude},${livePopupSos.longitude}`} target="_blank" rel="noreferrer" className="underline font-bold">
                      (Open Map)
                    </a>
                  </p>
                )}
              </div>
              {(() => {
                const triage = parseTriage(livePopupSos.acoustic_triage);
                if (!triage) return null;
                return (
                  <div className="p-3 rounded-xl bg-espresso-900 text-sand-100 text-[11px] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-terracotta-300 uppercase tracking-wider">Agnes AI Triage</span>
                      <span className="px-2 py-0.5 rounded-full bg-crimson-600 text-white font-bold text-[10px]">
                        {triage.level} · {triage.score}/100
                      </span>
                    </div>
                    <p className="text-sand-200">{triage.directive}</p>
                  </div>
                );
              })()}
              {popupRanked.length > 0 ? (
                <div className="space-y-2 pt-1">
                  <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 block">
                        Nearest Free QRT Recommended
                      </span>
                      <strong className="text-xs text-espresso-900">
                        {popupRanked[0].name} ({popupRanked[0].id})
                      </strong>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-600 text-white font-bold text-[11px] shrink-0">
                      {isFinite(popupDistance(popupRanked[0])) ? `${Math.round(popupDistance(popupRanked[0]))} m away` : 'Free'}
                    </span>
                  </div>
                  <label className="block font-bold text-espresso-900">
                    Select Nearest QRT Responder
                    <select
                      className="mt-1 w-full p-2.5 border border-sand-300 rounded-xl bg-white"
                      value={popupRanked.some((u) => u.id === popupResponderId) ? popupResponderId : popupRanked[0].id}
                      onChange={(e) => setPopupResponderId(e.target.value)}
                    >
                      {popupRanked.map((u) => {
                        const d = popupDistance(u);
                        return (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.id}){isFinite(d) ? ` · ${Math.round(d)} m away` : ''}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={async () => {
                      const targetUnit = popupRanked.some((u) => u.id === popupResponderId) ? popupResponderId : popupRanked[0].id;
                      await send('/assignments', { emergency_id: livePopupSos.id, responder_id: targetUnit });
                      setLivePopupSos(null);
                    }}
                    className="w-full py-3 bg-terracotta-500 hover:bg-terracotta-600 text-white font-bold rounded-2xl text-xs transition-colors shadow-warm-md"
                  >
                    Dispatch QRT Unit
                  </button>
                </div>
              ) : (
                <p className="text-xs font-semibold text-crimson-700">No available QRT responders right now.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function OperationsAdmin() {
  const [data, set] = useState<any>(),
    [message, say] = useState('Loading system status…');
  const load = () =>
    staffRequest('/staff/operations')
      .then((d) => {
        set(d);
        say('');
      })
      .catch((e) => say(e.message));
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="safety-panel space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-espresso-900">System Health &amp; Access</h2>
          <p className="text-xs text-espresso-600">
            Live status of the backend server, database, active staff logins, and alert retention rules.
          </p>
        </div>
        <button type="button" onClick={load} className="secondary-action">
          Refresh status
        </button>
      </div>

      {message && (
        <p role="status" className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
          {message}
        </p>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-white border border-sand-300 space-y-1">
              <div className="text-xs font-semibold text-espresso-500 uppercase tracking-wide">Backend Server</div>
              <div className="text-sm font-bold text-emerald-700">● API Online</div>
              <div className="text-xs text-espresso-600">Handling SOS &amp; portal requests</div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white border border-sand-300 space-y-1">
              <div className="text-xs font-semibold text-espresso-500 uppercase tracking-wide">Database</div>
              <div className={`text-sm font-bold ${data.database ? 'text-emerald-700' : 'text-crimson-700'}`}>
                ● {data.database ? 'Connected' : 'Unavailable'}
              </div>
              <div className="text-xs text-espresso-600">Storing SOS, QRT &amp; incident records</div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white border border-sand-300 space-y-1">
              <div className="text-xs font-semibold text-espresso-500 uppercase tracking-wide">SMS Gateway</div>
              <div className={`text-sm font-bold ${data.smsReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                ● {data.smsReady ? 'Configured' : 'Not Configured'}
              </div>
              <div className="text-xs text-espresso-600">
                {data.smsReady ? 'Ready to send SMS alerts' : 'Optional: add SMS keys to enable'}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white border border-sand-300 space-y-1">
              <div className="text-xs font-semibold text-espresso-500 uppercase tracking-wide">Active Logins</div>
              <div className="text-sm font-bold text-espresso-900">
                {data.sessions.length} {data.sessions.length === 1 ? 'Active Session' : 'Active Sessions'}
              </div>
              <div className="text-xs text-espresso-600">Staff currently signed in</div>
            </div>
          </div>

          <details className="rounded-2xl bg-white border border-sand-300 p-4">
            <summary className="cursor-pointer text-sm font-bold text-espresso-900 select-none">
              Sessions &amp; Recent Activity ({data.sessions.length} active · {data.events.length} recent logs)
            </summary>
            <div className="mt-3 space-y-3">
              <div>
                <div className="text-xs font-bold text-espresso-500 uppercase mb-1.5">Signed-In Sessions</div>
                {data.sessions.length === 0 ? (
                  <p className="text-xs text-espresso-500">No active sessions.</p>
                ) : (
                  <div className="space-y-1">
                    {data.sessions.map((s: any, i: number) => (
                      <div key={i} className="text-xs text-espresso-700 bg-sand-50 rounded-lg px-2.5 py-1.5 flex justify-between gap-2">
                        <span className="font-mono font-semibold">{s.id}</span>
                        <span className="text-espresso-500">Expires {new Date(s.expiresAt).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs font-bold text-espresso-500 uppercase mb-1.5">Recent Audit Events</div>
                {data.events.length === 0 ? (
                  <p className="text-xs text-espresso-500">No recent activity logged.</p>
                ) : (
                  <div className="space-y-1 max-h-48 overflow-y-auto">
                    {data.events.map((e: any, i: number) => (
                      <div key={i} className="text-xs text-espresso-700 bg-sand-50 rounded-lg px-2.5 py-1.5">
                        <span className="font-semibold text-espresso-900">{e.action}</span>
                        {e.actor ? ` by ${e.actor}` : ''}
                        {e.subject ? ` (${e.subject})` : ''} · <span className="text-espresso-500">{e.at} UTC</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </details>

          <form
            className="p-4 rounded-2xl bg-white border border-sand-300 flex flex-wrap items-center justify-between gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              try {
                await staffRequest('/staff/operations', {
                  method: 'PUT',
                  body: JSON.stringify({ sms: f.has('sms'), retention: Number(f.get('days')) || null }),
                });
                say('Policy saved.');
              } catch (e) {
                say((e as Error).message);
              }
            }}
          >
            <div className="flex flex-wrap items-center gap-5">
              <label className="text-xs font-semibold text-espresso-800 flex items-center gap-2">
                <span>Keep activity logs for:</span>
                <select
                  name="days"
                  defaultValue={data.policy.retention || 0}
                  className="px-2.5 py-1.5 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-espresso-900"
                >
                  <option value="0">Keep forever (all logs)</option>
                  {[30, 90, 365].map((n) => (
                    <option value={n} key={n}>
                      {n} days
                    </option>
                  ))}
                </select>
              </label>

              <label className={`text-xs font-semibold flex items-center gap-2 ${data.smsReady ? 'text-espresso-800' : 'text-espresso-400'}`}>
                <input
                  style={{ display: 'inline', width: 16, height: 16 }}
                  name="sms"
                  type="checkbox"
                  defaultChecked={!!data.policy.sms}
                  disabled={!data.smsReady}
                />
                <span>
                  Send SMS when a new SOS starts
                  {!data.smsReady && ' (requires SMS setup)'}
                </span>
              </label>
            </div>

            <button type="submit" className="secondary-action">
              Save policy
            </button>
          </form>
        </>
      )}
    </section>
  );
}
