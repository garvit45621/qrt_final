import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { GPSLocation } from "./LiveSOSMap";
import type { Fix, RescuePlan, RescueRoute } from "./rescueTypes";
export function RescueMap({
  location,
  live,
  origin,
  route,
  plan,
  observerMode = false,
}: {
  location: GPSLocation;
  live: boolean;
  origin?: Fix;
  route?: RescueRoute;
  plan?: Pick<RescuePlan,'hazards'|'id'|'safeZones'> | null;
  observerMode?: boolean;
}) {
  const div = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    person = useRef<L.Marker | null>(null);
  const latest = useRef(location);
  latest.current = location;
  const [tileError, warn] = useState(false);
  useEffect(() => {
    if (!div.current) return;
    const view = L.map(div.current).setView(
      [latest.current.latitude, latest.current.longitude],
      17,
    );
    map.current = view;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
    })
      .on("tileerror", () => warn(true))
      .on("tileload", () => warn(false))
      .addTo(view);
    person.current = L.marker(
      [latest.current.latitude, latest.current.longitude],
      {
        title: "Person needing help",
        alt: "SOS person marker",
        keyboard: true,
        icon: L.divIcon({ className: "sos-map-pin", iconSize: [24, 24] }),
      },
    )
      .addTo(view)
      .bindTooltip("Person needing help");
    const observer = new ResizeObserver(() => view.invalidateSize());
    observer.observe(div.current);
    return () => {
      observer.disconnect();
      view.remove();
      map.current = null;
      person.current = null;
    };
  }, []);
  useEffect(() => {
    const marker = person.current,
      view = map.current;
    if (!marker || !view) return;
    marker.setIcon(
      L.divIcon({
        className: "sos-map-pin" + (live ? "" : " stale"),
        iconSize: [24, 24],
      }),
    );
    marker.setTooltipContent(
      live ? "Live SOS location" : "Last known SOS location",
    );
    const from = marker.getLatLng(),
      start = performance.now();
    let frame = 0;
    const animate = (now: number) => {
      const t = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 1
        : Math.min(1, (now - start) / 500);
      marker.setLatLng([
        from.lat + (location.latitude - from.lat) * t,
        from.lng + (location.longitude - from.lng) * t,
      ]);
      if (t < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    if (!view.getBounds().contains([location.latitude, location.longitude]))
      view.panTo([location.latitude, location.longitude], { animate: false });
    const accuracy =
      location.accuracy != null
        ? L.circle([location.latitude, location.longitude], {
            radius: location.accuracy,
            color: "#ad2140",
            weight: 1,
            fillOpacity: 0.08,
          }).addTo(view)
        : null;
    return () => {
      cancelAnimationFrame(frame);
      accuracy?.remove();
    };
  }, [location.latitude, location.longitude, location.accuracy, live]);
  useEffect(() => {
    const view = map.current;
    if (!view) return;
    const layer = L.layerGroup().addTo(view);
    if (origin)
      L.circleMarker([origin.latitude, origin.longitude], {
        radius: 8,
        color: "#165cb7",
        fillOpacity: 1,
      })
        .bindTooltip(observerMode ? 'Route origin' : 'Your GPS position')
        .addTo(layer);
    if (route) {
      const line = L.polyline(
        route.coordinates.map(([lng, lat]) => [lat, lng]),
        { color: "#165cb7", weight: 5 },
      ).addTo(layer);
      view.fitBounds(line.getBounds(), { padding: [32, 32], maxZoom: 18 });
    }
    for (const hazard of plan?.hazards || []) {
      const label = document.createElement("span");
      label.textContent = `${hazard.title} · ${hazard.severity}`;
      L.circle([hazard.latitude, hazard.longitude], {
        radius: 40,
        color: "#a85b06",
        fillOpacity: 0.14,
      })
        .bindTooltip(label)
        .addTo(layer);
    }
    for (const zone of plan?.safeZones || []) {
      const label = document.createElement("span");
      label.textContent = `${zone.name} · verified campus waypoint`;
      L.circleMarker([zone.latitude, zone.longitude], {
        radius: 7,
        color: "#21634d",
        fillOpacity: 1,
      })
        .bindTooltip(label)
        .addTo(layer);
    }
    return () => {
      layer.remove();
    };
  }, [route, origin, plan?.id, observerMode]);
  return (
    <div className="qr-map-wrap">
      <div
        ref={div}
        className="qr-map"
        role="region"
        aria-label={live ? "Live SOS rescue map" : "Last known SOS rescue map"}
      />
      {tileError && (
        <p role="status">
          Map tiles unavailable. GPS coordinates and route instructions are
          shown below.
        </p>
      )}
      <div className="qr-map-legend">
        <span>SOS person · red</span>
        {origin && <span>{observerMode ? 'Route origin' : 'Your position'} · blue</span>}
        <span>Mapped hazard · amber</span>
      </div>
      <div className="qr-map-actions">
        <button
          type="button"
          onClick={() =>
            map.current?.setView(
              [latest.current.latitude, latest.current.longitude],
              17,
            )
          }
        >
          Recenter on person
        </button>
        {!observerMode && <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${location.latitude},${location.longitude}`}
          target="_blank"
          rel="noreferrer"
        >
          Open external navigation ↗
        </a>}
      </div>
    </div>
  );
}
