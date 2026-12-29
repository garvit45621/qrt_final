import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  Check,
  Clock,
  Crosshair,
  MapPin,
  RefreshCw,
  Route,
  Search,
  Shield,
  UserCheck,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { openTrackingSocket, staffRequest } from '../../api/client';

type StageKey =
  | 'studentSos'
  | 'securityAlert'
  | 'acknowledged'
  | 'qrtAssigned'
  | 'accepted'
  | 'enRoute'
  | 'arrived'
  | 'resolved';

const STAGES: { key: StageKey; label: string; detail: string }[] = [
  { key: 'studentSos', label: 'Student SOS', detail: 'Distress signal triggered from mobile app.' },
  { key: 'securityAlert', label: 'Security Alert', detail: 'Alert delivered to campus security dispatch.' },
  { key: 'acknowledged', label: 'Acknowledged', detail: 'Security officer confirmed receipt of alert.' },
  { key: 'qrtAssigned', label: 'QRT Assigned', detail: 'Nearest available QRT unit dispatched.' },
  { key: 'accepted', label: 'Accepted', detail: 'QRT responder accepted the assignment.' },
  { key: 'enRoute', label: 'En Route', detail: 'Responder is moving toward the location.' },
  { key: 'arrived', label: 'Arrived', detail: 'Responder reached the distress coordinates.' },
  { key: 'resolved', label: 'Resolved', detail: 'Emergency closed and location redacted.' },
];

type Overview = {
  activeSosCount: number;
  pendingAcknowledgement: number;
  awaitingAssignment: number;
  respondersEnRoute: number;
  resolvedCount: number;
  cancelledCount: number;
  avgResponseSeconds: number | null;
};

type HazardPin = {
  id: string;
  title: string;
  location: string;
  latitude: number;
  longitude: number;
  severity: string;
};

type TrackedIncident = {
  id: string;
  user_id: string;
  user_name: string;
  status: string;
  acoustic_triage: string | null;
  created_at: string | null;
  updated: string | null;
  latitude: number | null;
  longitude: number | null;
  location_name: string;
  accuracy: number | null;
  assigned_unit: string | null;
  assigned_by: string | null;
  assignment_status: string | null;
  eta_seconds: number | null;
  reassigned: boolean;
  assignments: Array<{
    id: string;
    responder_id: string;
    assigned_by: string;
    status: string;
    created_at: string | null;
    updated_at: string | null;
  }>;
  agnes: { generatedAt: string | null; status: 'generated' | 'not_generated' };
  stages: Record<StageKey, string | null> & { cancelled: string | null };
  events: Array<{ action: string; at: string | null; actor?: string; note?: string }>;
};

function parseSeverity(raw: string | null): string {
  if (!raw) return 'Unrated';
  if (raw.trim().startsWith('{')) {
    try {
      return JSON.parse(raw).threat_level || 'HIGH';
    } catch {}
  }
  if (raw.includes('CODE_RED_CRITICAL')) return 'CRITICAL';
  if (raw.includes('HIGH')) return 'HIGH';
  if (raw.includes('LOW')) return 'LOW';
  if (raw.includes('ELEVATED')) return 'ELEVATED';
  return 'Unrated';
}

function formatTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatShortDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDuration(sec: number | null): string {
  if (sec == null) return '—';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

function statusPillLabel(inc: TrackedIncident): string {
  if (inc.status === 'RESOLVED') return 'Resolved';
  if (inc.status === 'CANCELLED') return 'Cancelled';
  if (inc.assignment_status === 'arrived') return 'Arrived on site';
  if (inc.assignment_status === 'en_route' || inc.status === 'RESPONDER_ON_THE_WAY') return 'Responder en route';
  if (inc.assignment_status === 'accepted') return 'QRT accepted';
  if (inc.assigned_unit) return 'QRT assigned';
  if (inc.status === 'ACKNOWLEDGED') return 'Acknowledged';
  return 'Awaiting acknowledgement';
}

function LiveIncidentMap({
  latitude,
  longitude,
  label,
  hazards,
}: {
  latitude: number;
  longitude: number;
  label: string;
  hazards: HazardPin[];
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);

  useEffect(() => {
    if (!el.current || mapRef.current) return;
    const map = L.map(el.current, { zoomControl: true }).setView([latitude, longitude], 17);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    for (const h of hazards) {
      L.circleMarker([h.latitude, h.longitude], {
        radius: 6,
        color: '#b45309',
        weight: 2,
        fillColor: '#f59e0b',
        fillOpacity: 0.85,
      })
        .bindPopup(`<strong>Hazard: ${h.title}</strong><br/>${h.location} (${h.severity})`)
        .addTo(map);
    }

    const marker = L.circleMarker([latitude, longitude], {
      radius: 9,
      color: '#991b1b',
      weight: 3,
      fillColor: '#dc2626',
      fillOpacity: 0.95,
    })
      .bindPopup(`<strong>${label}</strong><br/>${latitude.toFixed(6)}, ${longitude.toFixed(6)}`)
      .addTo(map);

    mapRef.current = map;
    markerRef.current = marker;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    markerRef.current.setLatLng([latitude, longitude]);
    mapRef.current.panTo([latitude, longitude], { animate: true });
  }, [latitude, longitude]);

  const recenter = () => {
    mapRef.current?.setView([latitude, longitude], 17, { animate: true });
  };

  return (
    <div className="space-y-2">
      <div ref={el} className="rounded-xl overflow-hidden border border-sand-300" style={{ height: 220, width: '100%' }} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-espresso-500">
        <span>SOS person · red &nbsp; Mapped hazard · amber</span>
        <button
          type="button"
          onClick={recenter}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-sand-300 bg-white hover:bg-sand-50 text-espresso-800 font-semibold text-xs transition-colors"
        >
          <Crosshair size={12} /> Recenter on person
        </button>
      </div>
    </div>
  );
}

export function AdminTrackProgress() {
  const reducedMotion = useReducedMotion();
  const [overview, setOverview] = useState<Overview>({
    activeSosCount: 0,
    pendingAcknowledgement: 0,
    awaitingAssignment: 0,
    respondersEnRoute: 0,
    resolvedCount: 0,
    cancelledCount: 0,
    avgResponseSeconds: null,
  });
  const [hazards, setHazards] = useState<HazardPin[]>([]);
  const [incidents, setIncidents] = useState<TrackedIncident[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectedStage, setInspectedStage] = useState<StageKey | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'resolved' | 'cancelled'>('active');
  const [wsConnected, setWsConnected] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<number>(Date.now());
  const [now, setNow] = useState<number>(Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const data = await staffRequest('/sos/track-progress');
      if (data?.overview) setOverview(data.overview);
      if (Array.isArray(data?.hazards)) setHazards(data.hazards);
      const rawList: TrackedIncident[] = Array.isArray(data?.incidents) ? data.incidents : [];
      const list = [...rawList].sort(
        (a, b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0),
      );
      setIncidents(list);
      setSelectedId((prev) => {
        const latest = list[0];
        if (!latest) return null;
        if (statusFilter === 'active') return latest.id;
        return prev && list.some((i) => i.id === prev) ? prev : latest.id;
      });
      setLastSyncAt(Date.now());
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load SOS tracking progress.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const pollTimer = setInterval(() => void load(), 5000);
    const clockTimer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(pollTimer);
      clearInterval(clockTimer);
    };
  }, []);

  useEffect(() => {
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout>;
    let stopped = false;
    const connect = () => {
      socket = openTrackingSocket(
        (event) => {
          if (event.type === 'tracking_changed') {
            void load();
          }
        },
        (connected) => {
          setWsConnected(connected);
          if (!connected && !stopped) {
            retry = setTimeout(connect, 3000);
          }
        },
      );
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, []);

  const connectionState = useMemo(() => {
    if (!wsConnected && now - lastSyncAt > 15000) return 'Offline';
    if (now - lastSyncAt > 12000) return 'Stale';
    return 'Live';
  }, [wsConnected, lastSyncAt, now]);

  const filtered = useMemo(() => {
    const sorted = [...incidents].sort(
      (a, b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0),
    );
    const list = statusFilter === 'active' ? sorted.slice(0, 1) : sorted;
    return list.filter((inc) => {
      if (statusFilter === 'resolved' && inc.status !== 'RESOLVED') return false;
      if (statusFilter === 'cancelled' && inc.status !== 'CANCELLED') return false;
      if (!query.trim()) return true;
      return [inc.id, inc.user_name, inc.user_id, inc.assigned_unit, inc.location_name, inc.status]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase());
    });
  }, [incidents, statusFilter, query]);

  const selected = filtered.find((i) => i.id === selectedId) || filtered[0] || null;

  useEffect(() => {
    setInspectedStage(null);
  }, [selected?.id]);

  const getCurrentStageIndex = (inc: TrackedIncident) => {
    if (inc.status === 'RESOLVED' || inc.stages.resolved || inc.assignment_status === 'resolved') return 7;
    if (inc.stages.arrived || inc.assignment_status === 'arrived') return 6;
    if (inc.stages.enRoute || inc.assignment_status === 'en_route' || inc.status === 'RESPONDER_ON_THE_WAY') return 5;
    if (inc.stages.accepted || inc.assignment_status === 'accepted') return 4;
    if (inc.stages.qrtAssigned || inc.assigned_unit) return 3;
    if (inc.stages.acknowledged || inc.status === 'ACKNOWLEDGED') return 2;
    return 1;
  };

  return (
    <div className="space-y-5" aria-label="Track Progress Workspace">
      {/* Subtle Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            role="status"
            aria-label={`Connection status: ${connectionState}`}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
              connectionState === 'Live'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : connectionState === 'Stale'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-sand-100 text-espresso-700 border-sand-300'
            }`}
          >
            {connectionState === 'Offline' ? <WifiOff size={13} /> : <Wifi size={13} />}
            {connectionState}
          </span>
          <span className="text-xs text-espresso-500">
            {connectionState === 'Live' ? 'Streaming campus SOS updates' : 'Auto-reconnecting…'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sand-300 bg-white hover:bg-sand-50 text-xs font-semibold text-espresso-800 transition-colors"
          aria-label="Refresh track progress"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {error && (
        <p role="alert" className="p-3 rounded-xl bg-crimson-50 border border-crimson-200 text-xs font-semibold text-crimson-800">
          {error}
        </p>
      )}

      {/* 1. Top Overview (Interactive filter KPIs) */}
      <section aria-label="SOS response overview" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Active SOS', value: overview.activeSosCount, filter: 'active' as const, tone: 'text-crimson-700' },
          { label: 'Pending Ack', value: overview.pendingAcknowledgement, filter: 'active' as const, tone: 'text-amber-700' },
          { label: 'Awaiting QRT', value: overview.awaitingAssignment, filter: 'active' as const, tone: 'text-terracotta-700' },
          { label: 'En Route', value: overview.respondersEnRoute, filter: 'active' as const, tone: 'text-blue-700' },
          { label: 'Resolved', value: overview.resolvedCount, filter: 'resolved' as const, tone: 'text-emerald-700' },
          { label: 'Avg Response', value: formatDuration(overview.avgResponseSeconds), filter: 'all' as const, tone: 'text-espresso-900' },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => setStatusFilter(card.filter)}
            className="text-left p-3.5 rounded-2xl bg-white border border-sand-300/80 hover:border-sand-400 shadow-warm-sm transition-all"
          >
            <span className="text-[11px] font-semibold text-espresso-500 block">{card.label}</span>
            <strong className={`text-xl font-bold ${card.tone}`}>{card.value}</strong>
          </button>
        ))}
      </section>

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 2. Incident List */}
        <section aria-label="Incident list" className="lg:col-span-4 bg-white rounded-2xl border border-sand-300/90 p-4 shadow-warm-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-espresso-900">
              Incidents <span className="text-xs font-semibold text-espresso-400 ml-1">{filtered.length}</span>
            </h3>
          </div>

          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-espresso-400" />
            <input
              type="search"
              aria-label="Search SOS incidents"
              placeholder="Search ID, name or unit"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-sand-300 bg-sand-50/50 text-xs text-espresso-900 focus:bg-white focus:outline-none focus:border-terracotta-500"
            />
          </div>

          <select
            aria-label="Filter by SOS status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="w-full px-3 py-2 rounded-xl border border-sand-300 bg-white text-xs font-semibold text-espresso-800"
          >
            <option value="active">Active only</option>
            <option value="all">All statuses</option>
            <option value="resolved">Resolved only</option>
            <option value="cancelled">Cancelled only</option>
          </select>

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5" role="listbox" aria-label="Tracked SOS incidents">
            {filtered.length === 0 ? (
              <div className="text-xs text-espresso-500 py-6 text-center space-y-2.5">
                <p>{statusFilter === 'active' ? 'No active SOS is currently running.' : 'No SOS alerts match this filter.'}</p>
                {statusFilter === 'active' && overview.resolvedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter('resolved')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100 transition-colors"
                  >
                    <Check size={13} /> View Resolved SOS ({overview.resolvedCount})
                  </button>
                )}
              </div>
            ) : (
              filtered.map((inc) => {
                const isSelected = selected?.id === inc.id;
                const sev = parseSeverity(inc.acoustic_triage);
                return (
                  <button
                    key={inc.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => setSelectedId(inc.id)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-all space-y-1.5 ${
                      isSelected
                        ? 'bg-crimson-50/35 border-crimson-400 shadow-warm-sm'
                        : 'bg-white border-sand-200 hover:border-sand-300 hover:bg-sand-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-sm font-bold text-espresso-900 truncate">{inc.user_name || inc.user_id}</strong>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          sev === 'CRITICAL'
                            ? 'bg-crimson-100 text-crimson-800'
                            : sev === 'HIGH'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-sky-50 text-sky-800 border border-sky-200'
                        }`}
                      >
                        {sev}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-espresso-500 truncate">{inc.id}</div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-espresso-800">{statusPillLabel(inc)}</span>
                      <span className="text-espresso-500">{inc.assigned_unit || 'Unassigned'}</span>
                    </div>
                    <div className="text-[11px] text-espresso-400">{formatShortDate(inc.created_at)}</div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* 3. Selected Incident */}
        <section aria-label="Selected incident details" className="lg:col-span-8 bg-white rounded-2xl border border-sand-300/90 p-5 shadow-warm-sm space-y-5">
          {!selected ? (
            <div className="text-sm text-espresso-500 py-10 text-center space-y-3">
              <p>{statusFilter === 'active' ? 'No active SOS running right now.' : 'Select an SOS incident to inspect its live timeline.'}</p>
              {statusFilter === 'active' && overview.resolvedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('resolved')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
                >
                  <Check size={14} /> View Latest Resolved SOS ({overview.resolvedCount})
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-espresso-400 block">
                    Response Timeline
                  </span>
                  <h3 className="text-xl font-bold text-espresso-900 mt-0.5">{selected.user_name || selected.user_id}</h3>
                  <p className="font-mono text-xs text-espresso-500">{selected.id}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selected.reassigned && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                      <AlertTriangle size={12} /> Reassigned ({selected.assignments.length} units)
                    </span>
                  )}
                  {selected.status === 'CANCELLED' && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-crimson-50 border border-crimson-200 text-crimson-700 text-xs font-semibold">
                      <XCircle size={12} /> Cancelled {formatTime(selected.stages.cancelled)}
                    </span>
                  )}
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                      selected.status === 'RESOLVED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : selected.status === 'CANCELLED'
                        ? 'bg-sand-100 text-espresso-700 border-sand-300'
                        : 'bg-crimson-50 text-crimson-700 border-crimson-200'
                    }`}
                  >
                    {statusPillLabel(selected)}
                  </span>
                </div>
              </div>

              {/* Interactive Animated 8-Stage Timeline */}
              <div className="pt-2 pb-1">
                <ol
                  aria-label="SOS progress timeline"
                  className="flex flex-col md:flex-row md:items-start justify-between gap-3 md:gap-1"
                >
                  {STAGES.map((stage, idx) => {
                    const currentIdx = getCurrentStageIndex(selected);
                    const isCancelled = selected.status === 'CANCELLED';
                    const timestamp = selected.stages[stage.key];
                    const isCompleted =
                      Boolean(timestamp) ||
                      (selected.status === 'RESOLVED' && idx <= 7) ||
                      (!isCancelled && idx < currentIdx);
                    const isCurrent = !isCancelled && selected.status !== 'RESOLVED' && idx === currentIdx;
                    const showSignal = !isCancelled && selected.status !== 'RESOLVED' && idx === currentIdx && idx < STAGES.length - 1;
                    const isInspected = inspectedStage === stage.key;

                    return (
                      <li
                        key={stage.key}
                        aria-current={isCurrent ? 'step' : undefined}
                        className={`relative flex md:flex-col items-center md:text-center gap-3 md:gap-1.5 flex-1 ${
                          !isCompleted && !isCurrent ? 'opacity-50' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setInspectedStage(isInspected ? null : stage.key)}
                          title={`Inspect ${stage.label}`}
                          className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center border text-xs font-bold transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-terracotta-400 ${
                            isCompleted
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : isCurrent
                              ? `bg-white border-2 border-crimson-600 text-crimson-600 ${!reducedMotion ? 'animate-pulse' : ''}`
                              : 'bg-white border-sand-300 text-espresso-400'
                          }`}
                        >
                          {isCompleted ? <Check size={14} strokeWidth={2.5} /> : isCurrent ? <span className="w-2.5 h-2.5 rounded-full bg-crimson-600" /> : idx + 1}
                        </button>

                        <div className="flex flex-col md:items-center">
                          <span className={`text-[11px] font-bold ${isCurrent ? 'text-crimson-700' : 'text-espresso-800'}`}>
                            {stage.label}
                          </span>
                          <span className="text-[10px] font-mono text-espresso-400 min-h-[14px]">
                            {timestamp ? formatTime(timestamp) : '—'}
                          </span>
                        </div>

                        {idx < STAGES.length - 1 && (
                          <div
                            aria-hidden="true"
                            className="hidden md:block absolute top-4 left-[calc(50%+18px)] right-[calc(-50%+18px)] h-[2px] bg-sand-200 overflow-hidden"
                          >
                            <div className={`h-full transition-all duration-500 ${isCompleted ? 'bg-emerald-500 w-full' : 'w-0'}`} />
                            {showSignal && !reducedMotion && (
                              <motion.div
                                className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-crimson-500"
                                animate={{ left: ['0%', '92%'] }}
                                transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                              />
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>

                {inspectedStage && (
                  <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-sand-50 border border-sand-200 text-xs text-espresso-700 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>{STAGES.find((s) => s.key === inspectedStage)?.label}:</strong>{' '}
                      {STAGES.find((s) => s.key === inspectedStage)?.detail}
                    </span>
                    <span className="font-mono text-[11px] text-espresso-500">
                      {selected.stages[inspectedStage] ? formatShortDate(selected.stages[inspectedStage]) : 'Pending confirmation'}
                    </span>
                  </div>
                )}
              </div>

              {/* Officer & QRT Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-sand-50/70 border border-sand-200 text-xs">
                <div>
                  <span className="text-[11px] text-espresso-500 flex items-center gap-1.5">
                    <Shield size={13} className="text-espresso-400" /> Security Officer
                  </span>
                  <strong className="text-sm text-espresso-900 mt-0.5 block">
                    {selected.assigned_by || 'Awaiting officer'}
                  </strong>
                </div>
                <div>
                  <span className="text-[11px] text-espresso-500 flex items-center gap-1.5">
                    <UserCheck size={13} className="text-espresso-400" /> QRT responder
                  </span>
                  <strong className="text-sm text-espresso-900 mt-0.5 block">
                    {selected.assigned_unit || 'Unassigned'}
                  </strong>
                </div>
              </div>

              {/* Map + Agnes Rescue Plan */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-7 space-y-2">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-espresso-900 flex items-center gap-1.5">
                      <MapPin size={14} className="text-crimson-600" /> Last known location
                    </h4>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sand-100 text-espresso-600 border border-sand-200">
                      {selected.status === 'RESOLVED' || selected.status === 'CANCELLED' ? 'Redacted' : connectionState}
                    </span>
                  </div>

                  {selected.status === 'RESOLVED' || selected.status === 'CANCELLED' ? (
                    <div className="p-4 rounded-xl bg-sand-50 border border-sand-200 text-xs text-espresso-700 space-y-1">
                      <strong>Location hidden after SOS ended</strong>
                      <p>GPS coordinates are cleared once closed while preserving authorized audit history.</p>
                    </div>
                  ) : selected.latitude != null && selected.longitude != null ? (
                    <>
                      <LiveIncidentMap
                        latitude={selected.latitude}
                        longitude={selected.longitude}
                        label={selected.user_name || selected.id}
                        hazards={hazards}
                      />
                      <div className="text-xs text-espresso-600 space-y-0.5 pt-1">
                        <p className="font-mono">
                          {selected.latitude.toFixed(6)}, {selected.longitude.toFixed(6)} ·{' '}
                          {selected.accuracy != null ? `Accuracy ±${Math.round(selected.accuracy)}m` : 'Accuracy unavailable'}
                        </p>
                        <p className="text-[11px] text-espresso-500 flex items-center gap-1">
                          <Clock size={11} /> GPS updated {formatShortDate(selected.updated)}
                        </p>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-espresso-500">No GPS coordinates received yet.</p>
                  )}
                </div>

                <div className="md:col-span-5 p-4 rounded-2xl bg-sand-50/70 border border-sand-200 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-espresso-900 flex items-center gap-1.5">
                      <Route size={14} className="text-espresso-700" /> Agnes rescue plan
                    </h4>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        selected.agnes.status === 'generated'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-sand-200 text-espresso-700'
                      }`}
                    >
                      {selected.agnes.status === 'generated' ? 'Generated' : 'Pending'}
                    </span>
                  </div>
                  <p className="text-espresso-700">
                    {selected.agnes.generatedAt
                      ? `Plan generated at ${formatShortDate(selected.agnes.generatedAt)}. ETA: ${
                          selected.eta_seconds ? `${selected.eta_seconds}s` : 'Calculated in QRT view'
                        }.`
                      : 'No plan generated yet. Distance and ETA unavailable.'}
                  </p>
                  <p className="text-[11px] text-espresso-500 pt-2 border-t border-sand-200">
                    Route guidance requires human review.
                  </p>
                </div>
              </div>

              {/* Response History */}
              <div className="space-y-2 pt-2 border-t border-sand-200">
                <h4 className="text-sm font-bold text-espresso-900 flex items-center gap-1.5">
                  <Activity size={14} className="text-crimson-600" /> Response history
                </h4>
                {selected.events.length === 0 ? (
                  <p className="text-xs text-espresso-500">No events recorded yet.</p>
                ) : (
                  <ol className="space-y-1.5 text-xs">
                    {selected.events.map((ev, i) => (
                      <li key={i} className="flex items-center justify-between gap-3 py-1 border-b border-sand-100 last:border-0">
                        <span className="text-espresso-800">
                          <strong className="capitalize">{ev.action.replace(/_/g, ' ')}</strong>
                          {ev.actor ? <span className="text-espresso-500"> · {ev.actor}</span> : null}
                          {ev.note ? <span className="text-espresso-600"> — {ev.note}</span> : null}
                        </span>
                        <span className="font-mono text-[11px] text-espresso-400 shrink-0">{formatShortDate(ev.at)}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
