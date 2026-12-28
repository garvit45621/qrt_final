import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Flame, MoonStar, Radio, RefreshCw } from 'lucide-react';
import { staffRequest } from '../../api/client';

type SosPoint = {
  id: string;
  latitude: number;
  longitude: number;
  location_name: string;
  status: string;
};

type DarkSpotPoint = {
  id: string;
  title: string;
  location: string;
  latitude: number;
  longitude: number;
  severity: string;
  lumens: number;
  status: string;
};

type LayerFilter = 'all' | 'sos' | 'darkspots';

const BMSIT_CENTER: [number, number] = [13.1335, 77.5675];

function clusterPoints(points: SosPoint[]) {
  const buckets = new Map<string, { lat: number; lng: number; count: number; label: string }>();
  for (const p of points) {
    // ~45m spatial grid so nearby SOS hits accumulate into a hotspot
    const key = `${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      buckets.set(key, {
        lat: p.latitude,
        lng: p.longitude,
        count: 1,
        label: p.location_name || 'Campus Zone',
      });
    }
  }
  return Array.from(buckets.values()).sort((a, b) => b.count - a.count);
}

export function AdminHeatmapSection() {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const layerGroup = useRef<L.LayerGroup | null>(null);

  const [sosPoints, setSosPoints] = useState<SosPoint[]>([]);
  const [darkSpots, setDarkSpots] = useState<DarkSpotPoint[]>([]);
  const [filter, setFilter] = useState<LayerFilter>('all');
  const [loading, setLoading] = useState(true);

  const loadHeatmap = async () => {
    setLoading(true);
    try {
      const data = await staffRequest('/analytics/heatmap');
      setSosPoints(Array.isArray(data?.sosPoints) ? data.sosPoints : []);
      setDarkSpots(Array.isArray(data?.darkSpots) ? data.darkSpots : []);
    } catch {
      // Keep existing points if transient error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHeatmap();
  }, []);

  const sosHotspots = useMemo(() => clusterPoints(sosPoints), [sosPoints]);

  useEffect(() => {
    if (!mapEl.current || mapInstance.current) return;
    const map = L.map(mapEl.current, { zoomControl: true }).setView(BMSIT_CENTER, 17);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    const group = L.layerGroup().addTo(map);
    mapInstance.current = map;
    layerGroup.current = group;

    return () => {
      map.remove();
      mapInstance.current = null;
      layerGroup.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstance.current;
    const group = layerGroup.current;
    if (!map || !group) return;
    group.clearLayers();

    const bounds: [number, number][] = [];

    if (filter === 'all' || filter === 'sos') {
      for (const spot of sosHotspots) {
        const radius = Math.min(90, 28 + spot.count * 16);
        // Outer heat halo
        L.circle([spot.lat, spot.lng], {
          radius,
          color: '#dc2626',
          weight: 1,
          opacity: 0.4,
          fillColor: '#ef4444',
          fillOpacity: Math.min(0.45, 0.18 + spot.count * 0.08),
        }).addTo(group);

        // Inner intense core
        L.circleMarker([spot.lat, spot.lng], {
          radius: Math.min(16, 7 + spot.count * 2),
          color: '#991b1b',
          weight: 2,
          fillColor: '#dc2626',
          fillOpacity: 0.85,
        })
          .bindPopup(
            `<strong>SOS Hotspot (${spot.count} hit${spot.count > 1 ? 's' : ''})</strong><br/>${spot.label}<br/><small>${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}</small>`,
          )
          .addTo(group);

        bounds.push([spot.lat, spot.lng]);
      }
    }

    if (filter === 'all' || filter === 'darkspots') {
      for (const ds of darkSpots) {
        const isHigh = /high|critical/i.test(ds.severity);
        L.circle([ds.latitude, ds.longitude], {
          radius: isHigh ? 48 : 34,
          color: '#d97706',
          weight: 1,
          opacity: 0.45,
          fillColor: '#f59e0b',
          fillOpacity: isHigh ? 0.35 : 0.22,
        }).addTo(group);

        L.circleMarker([ds.latitude, ds.longitude], {
          radius: 7,
          color: '#92400e',
          weight: 2,
          fillColor: '#f59e0b',
          fillOpacity: 0.9,
        })
          .bindPopup(
            `<strong>Dark Spot: ${ds.title}</strong><br/>${ds.location}<br/><small>Severity: ${ds.severity} · ${ds.lumens} lx · ${ds.status}</small>`,
          )
          .addTo(group);

        bounds.push([ds.latitude, ds.longitude]);
      }
    }

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 17 });
    } else {
      map.setView(BMSIT_CENTER, 17);
    }
  }, [sosHotspots, darkSpots, filter]);

  return (
    <section className="safety-panel space-y-4" aria-label="Campus SOS and dark spot heatmaps">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-bold text-espresso-900">
            <Flame size={20} className="text-crimson-600" /> Campus Safety Heatmaps
          </h3>
          <p className="text-xs text-espresso-600">
            Live spatial density of triggered SOS alerts and reported dark spots across campus.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['all', `All (${sosPoints.length + darkSpots.length})`],
              ['sos', `SOS Hits (${sosPoints.length})`],
              ['darkspots', `Dark Spots (${darkSpots.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                filter === key
                  ? 'bg-espresso-900 text-white border-espresso-900'
                  : 'bg-white text-espresso-800 border-sand-300 hover:bg-sand-100'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void loadHeatmap()}
            className="secondary-action"
            disabled={loading}
            aria-label="Refresh heatmap"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      <div className="rounded-2xl overflow-hidden border border-sand-300 bg-sand-100 relative">
        <div ref={mapEl} style={{ height: '340px', width: '100%' }} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3.5 rounded-2xl bg-crimson-50/70 border border-crimson-200 space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-crimson-900">
            <Radio size={14} className="text-crimson-600" /> Top SOS Hit Zones
          </div>
          {sosHotspots.length === 0 ? (
            <p className="text-espresso-600">No geotagged SOS hits recorded yet.</p>
          ) : (
            sosHotspots.slice(0, 3).map((spot, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2 text-espresso-800">
                <span className="truncate">{spot.label}</span>
                <span className="font-bold text-crimson-700 shrink-0">
                  {spot.count} hit{spot.count > 1 ? 's' : ''}
                </span>
              </div>
            ))
          )}
        </div>

        <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-amber-900">
            <MoonStar size={14} className="text-amber-600" /> Dark Spot Concentration
          </div>
          {darkSpots.length === 0 ? (
            <p className="text-espresso-600">No geotagged dark spots reported yet.</p>
          ) : (
            darkSpots.slice(0, 3).map((ds) => (
              <div key={ds.id} className="flex items-center justify-between gap-2 text-espresso-800">
                <span className="truncate">
                  {ds.title} ({ds.location})
                </span>
                <span className="font-bold text-amber-800 shrink-0">{ds.severity}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
