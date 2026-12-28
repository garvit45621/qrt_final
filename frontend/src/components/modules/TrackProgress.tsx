import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlarmClock,
  CheckCircle2,
  Clock3,
  History,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Route,
  Search,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { ProgressTimeline } from './ProgressTimeline';
import { RescueMap } from './RescueMap';
import { useProgress, type Detail, type Incident } from './useProgress';
import './qrtRescue.css';
import './safety.css';
import './trackProgress.css';

const labels: Record<string, string> = {
  pending: 'Awaiting acknowledgement',
  acknowledged: 'Awaiting assignment',
  assigned: 'QRT assigned',
  accepted: 'Accepted',
  en_route: 'En route',
  arrived: 'Arrived',
  resolved: 'Resolved',
  cancelled: 'Cancelled',
  rejected: 'Needs reassignment',
};
const events: Record<string, string> = {
  triggered: 'Student SOS',
  security_alert: 'Entered security queue',
  acknowledged: 'Acknowledged',
  rejected: 'Assignment declined',
  assigned: 'QRT assigned',
  agnes_plan_generated: 'Agnes plan generated',
  agnes_plan_revised: 'Agnes revision requested',
  agnes_plan_accepted: 'Agnes plan accepted',
};
const stamp = (at?: string | null) =>
  at
    ? new Date(at).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '—';
const duration = (seconds: number) =>
  seconds < 60 ? Math.round(seconds) + 's' : Math.floor(seconds / 60) + 'm ' + Math.round(seconds % 60) + 's';
const pretty = (value: string) => value.replace(/_/g, ' ').toLowerCase();
function Overview({ rows }: { rows: Incident[] }) {
  const active = rows.filter((r) => !r.closed);
  const samples = rows.flatMap((r) => (r.responseSeconds == null ? [] : [r.responseSeconds]));
  const tiles = [
    { label: 'Active SOS', value: active.length, icon: Radio },
    {
      label: 'Pending acknowledgement',
      value: active.filter((r) => r.status === 'pending').length,
      icon: AlarmClock,
    },
    {
      label: 'Awaiting assignment',
      value: active.filter((r) => ['acknowledged', 'rejected'].includes(r.status)).length,
      icon: UserRound,
    },
    {
      label: 'Responders en route',
      value: new Set(active.filter((r) => r.status === 'en_route').map((r) => r.responder)).size,
      icon: Navigation,
    },
    { label: 'Resolved', value: rows.filter((r) => r.status === 'resolved').length, icon: CheckCircle2 },
    {
      label: 'Avg. response · SOS to arrival',
      value: samples.length ? duration(samples.reduce((a, b) => a + b, 0) / samples.length) : '—',
      icon: Clock3,
    },
  ];
  return (
    <dl className="tp-metrics" aria-label="Campus response overview">
      {tiles.map(({ label, value, icon: Icon }) => (
        <div key={label}>
          <dt>
            <Icon size={17} aria-hidden />
            {label}
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
function IncidentDetail({
  row,
  detail,
  now,
  live,
}: {
  row: Incident;
  detail: Detail;
  now: number;
  live: boolean;
}) {
  const { location, plan } = detail;
  // Keep the Leaflet view stable across unchanged polling responses.
  const planKey = JSON.stringify(plan);
  const mapPlan = useMemo(() => (plan ? { ...plan, safeZones: [] } : null), [planKey]);
  const route = mapPlan?.route;
  const age = location ? Math.max(0, (now - Date.parse(location.received_at)) / 1000) : Infinity;
  const fresh = live && age <= 30;
  const status = age > 90 ? 'Offline' : fresh ? 'Live' : 'Stale';
  const eta =
    route && row.steps.en_route && !row.steps.arrived
      ? Date.parse(row.steps.en_route) + 1000 * route.durationSeconds
      : null;
  return (
    <article className="tp-card tp-detail">
      <header className="tp-heading">
        <div>
          <p className="tp-kicker">Response timeline</p>
          <h2>{row.name || 'SOS incident'}</h2>
          <small>{row.id}</small>
        </div>
        <span role="status" className={'tp-tag ' + row.status}>
          {labels[row.status] || row.status}
        </span>
      </header>
      <ProgressTimeline steps={row.steps} status={row.status} branches={detail.branches} />
      <dl className="tp-people">
        <div>
          <dt>
            <ShieldCheck size={15} /> Security Officer
          </dt>
          <dd>{row.officer || 'Awaiting officer'}</dd>
        </div>
        <div>
          <dt>
            <UserRound size={15} /> QRT responder
          </dt>
          <dd>{row.responder || 'Unassigned'}</dd>
        </div>
      </dl>
      {row.closed ? (
        <p className="tp-empty">Location sharing ended. GPS and route details are hidden.</p>
      ) : (
        <div className="tp-split">
          <section>
            <h3>
              <MapPin size={17} /> {fresh ? 'Live location' : 'Last known location'}{' '}
              <span className={'tp-tag ' + status}>{status}</span>
            </h3>
            {location ? (
              <>
                <RescueMap
                  key={row.id}
                  observerMode
                  location={location}
                  live={fresh}
                  route={route || undefined}
                  origin={mapPlan?.origin || undefined}
                  plan={mapPlan}
                />
                <p className="tp-fix">
                  {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)} ·{' '}
                  {location.accuracy == null
                    ? 'Accuracy unavailable'
                    : '±' + Math.round(location.accuracy) + ' m'}
                  <br />
                  GPS updated {stamp(location.received_at)}
                </p>
              </>
            ) : (
              <p className="tp-empty">No GPS fix received.</p>
            )}
          </section>
          <section className="tp-plan">
            <h3>
              <Route size={17} /> Agnes rescue plan
            </h3>
            {plan ? (
              <>
                <strong>
                  {plan.obsolete
                    ? 'Refresh needed'
                    : plan.reviewStatus === 'pending'
                      ? 'Awaiting human review'
                      : plan.reviewStatus === 'accepted'
                        ? 'Accepted'
                        : 'Revision requested'}
                </strong>
                <p>
                  Generated {stamp(plan.generatedAt)}
                  {plan.reviewer ? ' · Reviewed by ' + plan.reviewer : ''}
                </p>
                {plan.obsolete ? (
                  <p>Location or assignment changed. Previous route hidden.</p>
                ) : route ? (
                  <>
                    <h4>
                      {plan.selected ? 'Selected' : 'Suggested'} · {route.id}
                    </h4>
                    <p>
                      {route.distanceMeters} m · {duration(route.durationSeconds)} travel
                    </p>
                    <p>
                      {row.steps.arrived
                        ? 'Responder arrived'
                        : eta
                          ? 'ETA ' + new Date(eta).toLocaleTimeString() + ' (estimate)'
                          : 'ETA pending departure'}
                    </p>
                  </>
                ) : (
                  <p>No route available.</p>
                )}
                <h4>Mapped hazards · {plan.hazards.length}</h4>
                {plan.hazards.map((h) => (
                  <p key={h.id}>
                    {h.title} · {h.severity}
                    {route?.hazardIds.includes(h.id) ? ' · Near route' : ''}
                  </p>
                ))}
              </>
            ) : (
              <p>No plan generated yet. Distance and ETA unavailable.</p>
            )}
            <small>Route guidance requires human review.</small>
          </section>
        </div>
      )}
      <section className="tp-history">
        <h3>
          <History size={17} /> Response history
        </h3>
        <ol>
          {[
            { action: 'triggered', actor: '', at: row.steps.triggered },
            ...detail.history.filter((e) => e.action !== 'triggered'),
          ].map((e, i) => (
            <li key={i}>
              <span>{events[e.action] || labels[e.action] || pretty(e.action)}</span>
              <span>{e.actor}</span>
              <time>{stamp(e.at)}</time>
            </li>
          ))}
        </ol>
      </section>
    </article>
  );
}
export default function TrackProgress() {
  const { snapshot, error, chosen, select, refresh, state, received, now } = useProgress();
  const [query, search] = useState(''),
    [filter, setFilter] = useState('all');
  const rows = snapshot?.incidents || [];
  const visible = rows.filter(
    (r) =>
      (filter === 'all' || (filter === 'active' && !r.closed) || filter === r.status) &&
      [r.id, r.name, r.responder, r.officer, r.severity]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const row = visible.find((r) => r.id === chosen) || visible[0];
  const detail = snapshot?.selected;
  useEffect(() => {
    if (row && chosen !== row.id) select(row.id);
  }, [row?.id, chosen, select]);
  return (
    <div className="tp">
      <div className="tp-bar">
        <span role="status" className={'tp-tag ' + state}>
          <Activity size={14} />
          {state}
        </span>
        <span>
          {received ? 'Last sync ' + new Date(received).toLocaleTimeString() : 'Connecting to campus'}
          {state === 'Stale' ? ' · Reconnecting' : ''}
        </span>
        <button type="button" onClick={refresh}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!snapshot && !error && <p role="status">Loading campus incidents…</p>}
      {snapshot && (
        <>
          <Overview rows={rows} />
          <div className="tp-layout">
            <section className="tp-card tp-list" aria-label="Incident list">
              <h2>
                Incidents <small>{visible.length}</small>
              </h2>
              <label className="tp-search">
                <Search size={16} />
                <input
                  type="search"
                  aria-label="Search incidents"
                  placeholder="Search ID, name or unit"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <select
                aria-label="Filter by status"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="active">All active</option>
                {Object.entries(labels).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <div className="tp-rows">
                {visible.map((r) => (
                  <button type="button" key={r.id} aria-pressed={row === r} onClick={() => select(r.id)}>
                    <span className="tp-line">
                      <strong>{r.name || 'SOS incident'}</strong>
                      <span className={'tp-severity ' + (/critical|high/i.test(r.severity) ? 'urgent' : '')}>
                        {pretty(r.severity)}
                      </span>
                    </span>
                    <small>{r.id}</small>
                    <span className="tp-line">
                      <b>{labels[r.status] || r.status}</b>
                      <span>{r.responder || 'Unassigned'}</span>
                    </span>
                    <time>{stamp(r.steps.triggered)}</time>
                  </button>
                ))}
              </div>
              {!visible.length && (
                <p>{rows.length ? 'No matches. Try another filter.' : 'No SOS incidents for this campus.'}</p>
              )}
            </section>
            {row ? (
              detail?.id === row.id ? (
                <IncidentDetail row={row} detail={detail} now={now} live={state === 'Live'} />
              ) : (
                <p role="status">Loading response…</p>
              )
            ) : (
              <section className="tp-card tp-empty">
                <Radio size={30} />
                <h2>{rows.length ? 'No matching incident' : 'Waiting for campus alerts'}</h2>
                <p>
                  {rows.length
                    ? 'Change your search or status filter.'
                    : 'New SOS responses will appear automatically.'}
                </p>
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}
