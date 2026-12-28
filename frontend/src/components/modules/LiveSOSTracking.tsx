import { WalkingRoutes } from './WalkingRoutes';
import L from 'leaflet';
import { useEffect, useState } from 'react';
import { openTrackingSocket, staffRequest } from '../../api/client';
import { GPSLocation, LiveSOSMap } from './LiveSOSMap';

type Tracking = {
  snapshot?: boolean;
  contact?: string;
  userId: string;
  sosId: string;
  name: string;
  emergencyStatus: string;
  location: GPSLocation;
};
export function LiveSOSTracking({
  ids,
  self = false,
  origin,
}: {
  origin?: GeolocationCoordinates;
  ids: string[];
  self?: boolean;
}) {
  const [selected, setSelected] = useState('');
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const id = ids.includes(selected) ? selected : ids[0] || '';
  useEffect(() => {
    setTracking(null);
    setError('');
    if (!id) return;
    let sequence = 0;
    let active = true,
      socket: WebSocket | undefined,
      retry: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      const request = ++sequence;
      try {
        const data = await staffRequest(`/tracking/${encodeURIComponent(id)}/latest`);
        if (active && sequence === request) {
          setTracking(data);
          setError('');
        }
      } catch (err) {
        if (active && sequence === request) {
          const status = (err as { status?: number }).status;
          if (status === 401 || status === 403 || status === 404) setTracking(null);
          setError(
            status
              ? 'Live sharing is unavailable for this assignment.'
              : 'Connection lost. Showing the last received location if available.',
          );
        }
      }
    };
    const connect = () => {
      socket = openTrackingSocket(
        (event) => {
          if (event.type === 'connected' || event.sosId === id) void refresh();
        },
        (online) => {
          if (!active) return;
          setConnected(online);
          if (!online) retry = setTimeout(connect, 3000);
        },
      );
    };
    void refresh();
    connect();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const fallback = setInterval(() => void refresh(), 15000);
    return () => {
      active = false;
      clearTimeout(retry);
      clearInterval(tick);
      clearInterval(fallback);
      socket?.close();
      setConnected(false);
    };
  }, [id]);
  const stamp = tracking?.location?.received_at;
  const timestamp = stamp ? Date.parse(stamp.includes('T') ? stamp : stamp.replace(' ', 'T') + 'Z') : NaN;
  const age = Number.isFinite(timestamp) ? Math.max(0, Math.floor((now - timestamp) / 1000)) : null;
  const status =
    tracking?.snapshot || error || !connected || age === null || age > 90
      ? 'OFFLINE'
      : age > 30
        ? 'STALE'
        : 'LIVE';
  const meters =
    origin && tracking?.location
      ? L.latLng(origin.latitude, origin.longitude).distanceTo([
          tracking.location.latitude,
          tracking.location.longitude,
        ])
      : null;
  return (
    <section className="safety-panel" aria-label="Live SOS Tracking Map">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Live SOS Tracking Map</h2>
        <span role="status" className="text-sm">
          {!id ? 'Waiting for assignment' : connected ? '● Connected' : '○ Disconnected'}
        </span>
      </div>
      {!self && ids.length > 0 && (
        <label className="block">
          Assigned SOS{' '}
          <select className="border rounded-lg p-2" value={id} onChange={(e) => setSelected(e.target.value)}>
            {ids.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      )}
      {!id && <p>No active SOS assignments.</p>}
      {!self && id && <strong className="text-crimson-800">Emergency · SOS</strong>}
      {error && <p role="status">{error}</p>}
      {tracking?.location && tracking.sosId === id && (
        <>
          <div id={'person-' + id} tabIndex={-1} className="rounded-xl border p-4 space-y-1">
            <strong>
              {tracking.name} · {tracking.userId} · {tracking.sosId}
            </strong>
            {tracking.contact && <p>Emergency contact · {tracking.contact}</p>}
            <p className="text-sm">
              {status} · {tracking.emergencyStatus} ·{' '}
              {status === 'LIVE' ? 'Current location' : 'LAST KNOWN LOCATION'}
            </p>
            <p className="text-sm">
              {tracking.location.latitude.toFixed(6)}, {tracking.location.longitude.toFixed(6)}
              {tracking.location.accuracy != null
                ? ` · Accuracy ±${Math.round(tracking.location.accuracy)} m`
                : ''}
            </p>
            <p className="text-sm">
              Last updated {Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : 'unknown'} ·{' '}
              {age ?? 'unknown'} seconds ago
            </p>
          </div>
          {meters !== null && (
            <p>
              {Math.round(meters)} m straight-line · {Math.ceil(meters / 80)} min at 80 m/min before detours
            </p>
          )}
          <LiveSOSMap
            key={id}
            onSelect={() => document.getElementById('person-' + id)?.focus()}
            location={tracking.location}
            live={status === 'LIVE'}
          />
          {!self && <WalkingRoutes key={id} destination={tracking.location} />}
        </>
      )}
    </section>
  );
}
