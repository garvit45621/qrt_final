import L from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import { staffRequest } from '../../api/client';

type Fix = { latitude: number; longitude: number };
type Route = { line: L.LatLng[]; distance: number; duration: number; near: string[] };
const router = import.meta.env.VITE_WALK_ROUTER_URL?.replace(/\/$/, '');
function nearPath(fix: Fix, line: L.LatLng[]) {
  const p = L.latLng(fix.latitude, fix.longitude);
  const projection = L.CRS.EPSG3857;
  return line.some(
    (to, i) =>
      i > 0 &&
      p.distanceTo(
        projection.unproject(
          L.LineUtil.closestPointOnSegment(
            projection.project(p),
            projection.project(line[i - 1]),
            projection.project(to),
          ),
        ),
      ) <= 40,
  );
}

export function WalkingRoutes({ destination }: { destination?: Fix }) {
  const [routes, set] = useState<Route[]>([]),
    [index, choose] = useState(0),
    [message, say] = useState('');
  const [busy, wait] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const route = routes[index];
  useEffect(() => {
    if (!ref.current || !route) return;
    const map = L.map(ref.current);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
    }).addTo(map);
    const path = L.polyline(route.line, { color: '#165cb7', weight: 6 }).addTo(map);
    map.fitBounds(path.getBounds(), { padding: [18, 18], maxZoom: 18 });
    return () => {
      map.remove();
    };
  }, [route]);
  async function plan(target: Fix) {
    wait(true);
    set([]);
    choose(0);
    say('Getting a location fix…');
    try {
      const { coords } = await new Promise<GeolocationPosition>((ok, fail) =>
        navigator.geolocation.getCurrentPosition(ok, fail, { timeout: 12000, enableHighAccuracy: true }),
      );
      const { darkSpots } = await staffRequest('/darkspots');
      const hazards = darkSpots.filter(
        (h: any) => h.status !== 'Resolved' && Number.isFinite(h.latitude) && Number.isFinite(h.longitude),
      );
      say('Checking walking routes…');
      const response = await fetch(
        router +
          '/' +
          coords.longitude +
          ',' +
          coords.latitude +
          ';' +
          target.longitude +
          ',' +
          target.latitude +
          '?alternatives=true&overview=full&geometries=geojson',
        { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12000) },
      );
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!data.routes?.length) throw Error();
      const choices: Route[] = data.routes.map((r: any) => {
        const line = r.geometry.coordinates.map(([lng, lat]: number[]) => L.latLng(lat, lng));
        const near = hazards.filter((h: Fix) => nearPath(h, line)).map((h: any) => h.title);
        return { line, distance: r.distance, duration: r.duration, near };
      });
      set(choices.sort((a, b) => a.near.length - b.near.length || a.duration - b.duration));
      say(
        'Fewest mapped hazards within 40 m first, then shortest time. ' +
          hazards.length +
          ' open GPS reports checked. Unreported hazards may exist.',
      );
    } catch (error) {
      say(
        (error as GeolocationPositionError)?.code === 1
          ? 'Location permission denied.'
          : 'Unable to plan a walk. Check GPS, connectivity and walking service coverage.',
      );
    } finally {
      wait(false);
    }
  }
  if (!router)
    return (
      <p>
        SafeWalk route comparison needs a campus walking server. Check the hazard map or contact dispatch.
      </p>
    );
  return (
    <details>
      <summary>SafeWalk · Compare walking routes</summary>
      <p>
        Planning sends your GPS and destination to {router}. Routes use the destination at the time of your
        request. Recheck before leaving.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void plan(destination || { latitude: Number(f.get('lat')), longitude: Number(f.get('lng')) });
        }}
      >
        {!destination && (
          <div className="safety-row">
            <label>
              Destination latitude
              <input required name="lat" type="number" min="-90" max="90" step="any" />
            </label>
            <label>
              Destination longitude
              <input required name="lng" type="number" min="-180" max="180" step="any" />
            </label>
          </div>
        )}
        <button disabled={busy}>Plan from my GPS</button>
      </form>
      <p role="status">{message}</p>
      <div className="safety-row">
        {routes.map((r, i) => (
          <button key={i} aria-pressed={i === index} onClick={() => choose(i)}>
            Walk {i + 1} · {Math.round(r.distance)} m · {Math.ceil(r.duration / 60)} min · {r.near.length}{' '}
            hazards
          </button>
        ))}
      </div>
      {route && (
        <>
          <p>Nearby reports · {route.near.join(', ') || 'None mapped'}</p>
          <div ref={ref} role="region" aria-label="Selected walking route" />
        </>
      )}
    </details>
  );
}
