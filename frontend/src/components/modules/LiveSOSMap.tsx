import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type GPSLocation = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  received_at: string;
};
let googleLoader: Promise<void> | undefined;
function loadGoogle(key: string) {
  if (!googleLoader)
    googleLoader = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}`;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Google Maps unavailable'));
      document.head.appendChild(script);
    });
  return googleLoader;
}

export function LiveSOSMap({
  location,
  live,
  onSelect,
}: {
  location: GPSLocation;
  live: boolean;
  onSelect?: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const adapter = useRef<
    { move: (lat: number, lng: number) => void; center: () => void; dispose: () => void } | undefined
  >(undefined);
  const latest = useRef(location);
  latest.current = location;
  const [tileError, warn] = useState(false);
  const [provider, setProvider] = useState('');
  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      if (!container.current) return;
      const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
      if (key) {
        try {
          await loadGoogle(key);
          if (cancelled || !container.current) return;
          let point = { lat: latest.current.latitude, lng: latest.current.longitude };
          const map = new google.maps.Map(container.current, { center: point, zoom: 16 });
          const marker = new google.maps.Marker({ map, position: point, title: 'SOS location' });
          marker.addListener('click', () => onSelect?.());
          let frame = 0;
          adapter.current = {
            move: (lat, lng) => {
              cancelAnimationFrame(frame);
              const from = marker.getPosition() || new google.maps.LatLng(point);
              const start = performance.now();
              point = { lat, lng };
              const animate = (now: number) => {
                const t = window.matchMedia('(prefers-reduced-motion: reduce)').matches
                  ? 1
                  : Math.min(1, (now - start) / 600);
                marker.setPosition({
                  lat: from.lat() + (lat - from.lat()) * t,
                  lng: from.lng() + (lng - from.lng()) * t,
                });
                if (t < 1) frame = requestAnimationFrame(animate);
              };
              frame = requestAnimationFrame(animate);
              map.panTo(point);
            },
            center: () => map.panTo(point),
            dispose: () => {
              cancelAnimationFrame(frame);
              marker.setMap(null);
              google.maps.event.clearInstanceListeners(map);
            },
          };
          setProvider('Google Maps');
          return;
        } catch {
          /* use the available map provider */
        }
      }
      if (cancelled || !container.current) return;
      let point: L.LatLngExpression = [latest.current.latitude, latest.current.longitude];
      const map = L.map(container.current).setView(point, 16);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      })
        .on('tileerror', () => warn(true))
        .on('tileload', () => warn(false))
        .addTo(map);
      const marker = L.marker(point, {
        title: 'SOS location',
        icon: L.divIcon({ className: 'sos-map-pin', iconSize: [24, 24] }),
      })
        .on('click', () => onSelect?.())
        .addTo(map);
      let frame = 0;
      adapter.current = {
        move: (lat, lng) => {
          cancelAnimationFrame(frame);
          const from = marker.getLatLng();
          const start = performance.now();
          point = [lat, lng];
          const animate = (now: number) => {
            const t = window.matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 1
              : Math.min(1, (now - start) / 600);
            marker.setLatLng([from.lat + (lat - from.lat) * t, from.lng + (lng - from.lng) * t]);
            if (t < 1) frame = requestAnimationFrame(animate);
          };
          frame = requestAnimationFrame(animate);
          if (!map.getBounds().contains(point)) map.panTo(point);
        },
        center: () => map.panTo(point),
        dispose: () => {
          cancelAnimationFrame(frame);
          map.remove();
        },
      };
      setProvider('OpenStreetMap');
    };
    void start();
    return () => {
      cancelled = true;
      adapter.current?.dispose();
      adapter.current = undefined;
    };
  }, []);
  useEffect(() => {
    adapter.current?.move(location.latitude, location.longitude);
  }, [location.latitude, location.longitude]);
  return (
    <div className={live ? 'space-y-2' : 'last-fix space-y-2'}>
      <div
        ref={container}
        role="region"
        aria-label={live ? 'Live SOS location map' : 'Last known SOS location map'}
        style={{ height: 360, width: '100%', borderRadius: 16, zIndex: 0 }}
      />
      {tileError && <p role="status">Map tiles unavailable. Use the coordinates above.</p>}
      <div className="flex flex-wrap gap-3 items-center text-sm">
        <button className="primary-action" onClick={() => adapter.current?.center()}>
          Recenter on person
        </button>
        <a
          className="underline"
          target="_blank"
          rel="noreferrer"
          href={`https://www.google.com/maps/dir/?api=1&destination=${location.latitude},${location.longitude}`}
        >
          Directions in Google Maps
        </a>
        <small>{provider}</small>
      </div>
    </div>
  );
}
