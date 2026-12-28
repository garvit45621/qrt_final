import { useCallback, useEffect, useRef, useState } from 'react';
import { openTrackingSocket, staffRequest } from '../../api/client';
import type { GPSLocation } from './LiveSOSMap';
import type { Fix, RescuePlan, RescueRoute } from './rescueTypes';

export type Incident = {
  id: string;
  name: string | null;
  status: string;
  closed: boolean;
  steps: Record<string, string | null>;
  severity: string;
  officer: string | null;
  responder: string | null;
  responseSeconds: number | null;
};
export type Detail = {
  id: string;
  history: { actor: string; action: string; at: string }[];
  branches: { unit: string; officer: string; at: string; rejected: string | null }[];
  location: GPSLocation | null;
  plan:
    | (Pick<RescuePlan, 'id' | 'generatedAt' | 'reviewStatus' | 'hazards'> & {
        reviewer?: string;
        selected?: string;
        route: RescueRoute | null;
        origin: Fix | null;
        obsolete: boolean;
      })
    | null;
};
type Snapshot = { incidents: Incident[]; selected: Detail | null };

export function useProgress() {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [received, setReceived] = useState(0);
  const [chosen, choose] = useState('');
  const requested = useRef('');
  const refresh = useRef<() => void>(() => {});
  const select = useCallback((id: string) => {
    if (requested.current === id) return;
    requested.current = id;
    choose(id);
    refresh.current();
  }, []);
  useEffect(() => {
    let stopped = false,
      busy = false,
      again = false;
    let socket: WebSocket | undefined, retry: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | undefined;
    async function load() {
      if (stopped) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      const id = requested.current;
      request = new AbortController();
      const timeout = setTimeout(() => request?.abort(), 8500);
      try {
        const data: Snapshot = await staffRequest(
          '/staff/progress' + (id ? '?id=' + encodeURIComponent(id) : ''),
          { signal: request.signal },
        );
        if (stopped || id !== requested.current) return;
        setSnapshot(data);
        setError('');
        setReceived(Date.now());
      } catch (e) {
        if (stopped || id !== requested.current) return;
        const status = (e as { status?: number }).status;
        if (status === 401 || status === 403 || status === 404) {
          setSnapshot(undefined);
          setError((e as Error).message);
          if (status === 404 && id) {
            requested.current = '';
            choose('');
            again = true;
          }
        } else setError('Unable to refresh. Retrying automatically.');
      } finally {
        clearTimeout(timeout);
        busy = false;
        if (again && !stopped) {
          again = false;
          void load();
        }
      }
    }
    refresh.current = load;
    function reconnect() {
      if (stopped) return;
      setConnected(false);
      clearTimeout(retry);
      retry = setTimeout(connect, 2500);
    }
    function connect() {
      if (stopped) return;
      try {
        socket = openTrackingSocket(
          (event) => {
            if (event.type === 'tracking_changed' || event.type === 'connected') void load();
          },
          (online) => {
            if (!stopped) {
              if (online) setConnected(true);
              else reconnect();
            }
          },
        );
      } catch {
        reconnect();
      }
    }
    function offline() {
      setConnected(false);
      setError('Offline. Showing the last successful update.');
    }
    function online() {
      void load();
      if (!socket || socket.readyState === 3) {
        clearTimeout(retry);
        connect();
      }
    }
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    void load();
    connect();
    const poll = setInterval(load, 10000),
      clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      stopped = true;
      request?.abort();
      clearTimeout(retry);
      clearInterval(poll);
      clearInterval(clock);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      socket?.close();
    };
  }, []);
  const state = error
    ? 'Offline'
    : !received
      ? 'Connecting'
      : !connected || now - received > 15000
        ? 'Stale'
        : 'Live';
  return { snapshot, error, chosen, select, refresh: () => refresh.current(), state, received, now };
}
