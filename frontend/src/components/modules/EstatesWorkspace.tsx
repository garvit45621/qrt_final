import { WalkingRoutes } from './WalkingRoutes';
import { CampusMap } from './CampusOperations';
import { useEffect, useState } from 'react';
import { MapPin, Wrench } from 'lucide-react';
import { staffRequest } from '../../api/client';
export function EstatesWorkspace() {
  const [hazards, setHazards] = useState<any[]>([]),
    [tasks, setTasks] = useState<any[]>([]);
  const [hazardId, setHazardId] = useState(''),
    [owner, setOwner] = useState(''),
    [notes, setNotes] = useState('');
  const [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const data = await staffRequest('/maintenance');
      setHazards(data.hazards);
      setTasks(data.tasks);
    } catch (error) {
      setError((error as Error).message);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const save = async (path: string, method: string, body: object) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await staffRequest(path, { method, body: JSON.stringify(body) });
      await load();
      setMessage('Maintenance records updated.');
      return true;
    } catch (error) {
      setError((error as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const [query, search] = useState('');
  const [gps, locate] = useState<GeolocationCoordinates>();
  const filtered = hazards.filter((h) =>
    [h.title, h.location, h.severity, h.status, h.reported_at]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const durations = tasks
    .filter((t) => t.status === 'resolved')
    .map((t) => Date.parse(t.updated_at) - Date.parse(hazards.find((h) => h.id === t.hazard_id)?.reported_at))
    .filter(Number.isFinite);
  return (
    <div className="staff-administration">
      <section className="safety-panel">
        <h2>Lighting & maintenance</h2>
        <label>
          Filter by area, building, severity, status or date
          <input type="search" value={query} onChange={(e) => search(e.target.value)} />
        </label>
        <CampusMap items={filtered} select={setHazardId} />
        <WalkingRoutes />
        <p>
          {durations.length} completed ·{' '}
          {durations.length
            ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length / 60000) +
              ' min average from report to completion'
            : 'No completion times yet'}
        </p>
        <details>
          <summary>Report a hazard</summary>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              if (
                await save('/darkspots', 'POST', {
                  ...Object.fromEntries(new FormData(form)),
                  latitude: gps?.latitude,
                  longitude: gps?.longitude,
                })
              ) {
                form.reset();
                locate(undefined);
              }
            }}
          >
            <label>
              Hazard
              <input name="title" required />
            </label>
            <label>
              Building or area
              <input name="location" required />
            </label>
            <label>
              Description
              <input name="description" required />
            </label>
            <div className="safety-row">
              <select aria-label="Severity" name="severity">
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  navigator.geolocation
                    ? navigator.geolocation.getCurrentPosition(
                        (p) => locate(p.coords),
                        () => setError('GPS unavailable. Enter the location manually.'),
                      )
                    : setError('GPS unavailable')
                }
              >
                Attach my GPS as hazard location
              </button>
              {gps && (
                <button type="button" onClick={() => locate(undefined)}>
                  Remove GPS ±{Math.round(gps.accuracy)} m
                </button>
              )}
              <button disabled={busy}>Report hazard</button>
            </div>
          </form>
        </details>
      </section>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <section className="ops-summary" aria-label="Infrastructure summary">
        {[
          ['Reported hazards', hazards.length],
          ['Open hazards', hazards.filter((h) => h.status !== 'Resolved').length],
          ['Active tasks', tasks.filter((t) => t.status !== 'resolved').length],
        ].map(([label, value]) => (
          <div className="ops-metric" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </section>
      <div className="staff-form-grid">
        <section className="loading-surface">
          <h2 className="text-2xl font-bold mb-4">Campus hazards</h2>
          {!hazards.length && <p>No reported hazards.</p>}
          <div className="grid gap-4">
            {filtered.map((hazard) => (
              <article key={hazard.id} className="border-b pb-4">
                <h3 className="font-bold flex gap-2">
                  <MapPin size={18} />
                  {hazard.title}
                </h3>
                <p>{hazard.location}</p>
                <p>
                  {hazard.severity} · Reported → {hazard.status} · {hazard.reported_at} UTC
                </p>
              </article>
            ))}
          </div>
        </section>
        <section className="loading-surface">
          <h2 className="text-2xl font-bold">Assign maintenance</h2>
          <form
            className="staff-login-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (await save('/maintenance', 'POST', { hazard_id: hazardId, assignee: owner, notes })) {
                setOwner('');
                setNotes('');
              }
            }}
          >
            <label htmlFor="maintenance-hazard">Reported hazard</label>
            <select
              id="maintenance-hazard"
              required
              value={hazardId}
              onChange={(event) => setHazardId(event.target.value)}
            >
              <option value="">Choose hazard</option>
              {hazards
                .filter((h) => h.status !== 'Resolved')
                .map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.title}
                  </option>
                ))}
            </select>
            <label htmlFor="maintenance-owner">Maintenance owner or team</label>
            <input
              id="maintenance-owner"
              required
              maxLength={120}
              value={owner}
              onChange={(event) => setOwner(event.target.value)}
            />
            <label htmlFor="maintenance-notes">Work notes</label>
            <textarea
              id="maintenance-notes"
              value={notes}
              maxLength={10000}
              onChange={(event) => setNotes(event.target.value)}
              className="border rounded-xl p-3"
            />
            <button className="primary-action" disabled={busy}>
              Create maintenance task
            </button>
          </form>
        </section>
      </div>
      <section className="loading-surface">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Wrench size={22} /> Maintenance progress
        </h2>
        {!tasks.length && <p className="mt-4">No maintenance tasks yet.</p>}
        <div className="grid gap-4 mt-4">
          {tasks.map((task) => (
            <article key={task.id} className="border-b pb-4">
              <h3 className="font-bold">
                {hazards.find((h) => h.id === task.hazard_id)?.title || task.hazard_id}
              </h3>
              <p>{task.assignee}</p>
              <p>{task.notes}</p>
              <label className="block mt-3">
                Task status{' '}
                <select
                  aria-label={`Status for ${task.assignee}`}
                  disabled={busy}
                  value={task.status}
                  onChange={(event) =>
                    save('/maintenance/' + task.id, 'PATCH', { status: event.target.value })
                  }
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In progress</option>
                  <option value="resolved">Resolved</option>
                </select>
              </label>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
