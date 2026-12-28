import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { openTrackingSocket, staffRequest } from '../../api/client';

const stamp = (s: string) => Date.parse(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
const fixed = (p: any) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude);
const point = (p: any) => L.latLng(p.latitude, p.longitude);
const stale = (p: any) => p.updated && Date.now() - stamp(p.updated) > 30000;
export function CampusMap({ items, select, selectedId }: { items: any[]; select: (id: string) => void; selectedId?: string }) {
  const div = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null);
  const markers = useRef<Map<string, L.Marker>>(new Map());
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
      const name = (p.title || p.user_name || p.id) + (stale(p) ? ' · Last known' : '');
      const label = document.createElement('span');
      label.textContent = name;
      const old = markers.current.get(p.id);
      if (old) {
        old.setLatLng(point(p));
        old.setTooltipContent(label);
        old.setIcon(L.divIcon({ className: 'sos-map-pin' + (stale(p) ? ' stale' : p.unit ? ' unit' : ''), iconSize: [21, 21] }));
        continue;
      }
      const marker = L.marker(point(p), {
        title: name,
        alt: name,
        icon: L.divIcon({
          className: 'sos-map-pin' + (stale(p) ? ' stale' : p.unit ? ' unit' : ''),
          iconSize: [21, 21],
        }),
      })
        .bindTooltip(label)
        .on('click', () => select(p.id))
        .addTo(map.current);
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
        items={[
          ...visible,
          ...(visible.some((r) => !closed(r))
            ? units
                .filter((u) => fixed(u.position))
                .map((u) => ({ ...u.position, id: u.id, title: u.name, unit: true }))
            : []),
        ]}
        select={(value) => {
          const unit = units.find((u) => u.id === value);
          if (unit) report(unit.name + (unit.busy ? ' · Assigned' : ' · Available'));
          else pick(value);
        }}
      />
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
              <select aria-label="Available QRT responder" id="security-responder-select" defaultValue={ranked[0].id}>
                {ranked.map(u => <option key={u.id} value={u.id}>{u.name}{isFinite(distance(u)) ? ` · ${Math.round(distance(u))} m straight-line` : ''}</option>)}
              </select>
              <button onClick={() => send('/assignments', { emergency_id: current.id, responder_id: (document.getElementById('security-responder-select') as HTMLSelectElement).value })}>Assign responder</button>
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
    <section className="safety-panel">
      <h2>System health & access</h2>
      <p role="status">{message}</p>
      <button onClick={load}>Refresh status</button>
      {data && (
        <>
          <p>
            API online · Database {data.database ? 'online' : 'unavailable'} · SMS{' '}
            {data.smsReady ? 'configured' : 'not configured'} · {data.sessions.length} active sessions
          </p>
          <details>
            <summary>Sessions and recent activity</summary>
            {data.sessions.map((s: any, i: number) => (
              <p key={i}>
                {s.id} · expires {new Date(s.expiresAt).toLocaleString()}
              </p>
            ))}
            {data.events.map((e: any, i: number) => (
              <p key={i}>
                {e.at} UTC · {e.actor} · {e.action} · {e.subject}
              </p>
            ))}
          </details>
          <form
            className="safety-row"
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
            <label>
              Activity log retention{' '}
              <select name="days" defaultValue={data.policy.retention || 0}>
                <option value="0">Keep all</option>
                {[30, 90, 365].map((n) => (
                  <option value={n} key={n}>
                    {n} days
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                style={{ display: 'inline', width: 20, verticalAlign: 'middle' }}
                name="sms"
                type="checkbox"
                defaultChecked={!!data.policy.sms}
                disabled={!data.smsReady}
              />{' '}
              SMS on new tracked SOS
            </label>
            <button>Save policy</button>
          </form>
        </>
      )}
    </section>
  );
}
