import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { staffRequest } from '../../api/client';

const stamp = (s: string) => Date.parse(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
const fixed = (p: any) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude);
const point = (p: any) => L.latLng(p.latitude, p.longitude);
const stale = (p: any) => p.updated && Date.now() - stamp(p.updated) > 30000;
export function CampusMap({ items, select }: { items: any[]; select: (id: string) => void }) {
  const div = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null);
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
    };
  }, [!!pins.length]);
  useEffect(() => {
    if (!map.current) return;
    const group = L.layerGroup().addTo(map.current);
    for (const p of pins) {
      const name = (p.title || p.user_name || p.id) + (stale(p) ? ' · Last known' : '');
      const label = document.createElement('span');
      label.textContent = name;
      L.marker(point(p), {
        title: name,
        alt: name,
        icon: L.divIcon({
          className: 'sos-map-pin' + (stale(p) ? ' stale' : p.unit ? ' unit' : ''),
          iconSize: [21, 21],
        }),
      })
        .bindTooltip(label)
        .on('click', () => select(p.id))
        .addTo(group);
    }
    return () => {
      group.remove();
    };
  }, [items]);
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
  async function load() {
    const [alerts, people] = await Promise.all([
      staffRequest('/sos/active?all=true'),
      staffRequest('/assignments/responders'),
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
  }
  useEffect(() => {
    const poll = () =>
      load()
        .then(() => say(''))
        .catch(() => say('Connection lost. Last received records may be outdated.'));
    void poll();
    const timer = setInterval(poll, 5000);
    return () => clearInterval(timer);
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
  const distance = (u: any) =>
    fixed(u.position) && fixed(current) ? point(u.position).distanceTo(point(current)) : Infinity;
  const ranked = units.filter((u) => !u.busy).sort((a, b) => distance(a) - distance(b));
  const [feedback, report] = useState('');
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
    <section className="safety-panel">
      <h2>Dispatch map</h2>
      <p role="status">{notice}</p>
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
      <p role="status">
        {msg || visible.length + ' matching alerts · ' + ranked.length + ' available responders'}
      </p>
      <CampusMap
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
      <div className="safety-row">
        {visible.map((r) => (
          <button key={r.id} aria-pressed={current === r} onClick={() => pick(r.id)}>
            {r.events.some((e: any) => e.action === 'critical') ? 'Critical · ' : ''}
            {r.id} · {r.status} {stale(r) ? '· Last known' : ''}
          </button>
        ))}
      </div>
      {current && !closed(current) && (
        <div key={current.id}>
          <strong>
            {current.user_name} · {current.location_name}
          </strong>
          <p>
            {current.user_id} · {new Date(current.created_at).toLocaleString()} · {current.status}
          </p>
          <p>
            {current.latitude}, {current.longitude} · {stale(current) ? 'Last known' : 'Updated'}{' '}
            {new Date(stamp(current.updated)).toLocaleString()}
          </p>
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
            {!current.assigned_unit &&
              ranked.map((u) => (
                <button
                  key={u.id}
                  onClick={() => send('/assignments', { emergency_id: current.id, responder_id: u.id })}
                >
                  Assign {u.name} ·{' '}
                  {isFinite(distance(u)) ? Math.round(distance(u)) + ' m straight-line' : 'GPS unavailable'}
                </button>
              ))}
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
          {current.events.map((e: any, i: number) => (
            <p key={i}>
              {e.at} UTC · {e.action} {e.note}
            </p>
          ))}
        </div>
      )}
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
