import { useEffect, useState } from "react";
import { openTrackingSocket, staffRequest } from "../../api/client";
import type { GPSLocation } from "./LiveSOSMap";
import { parseTime } from "./rescueTypes";
type Tracking = {
  sosId: string;
  userId: string;
  name: string;
  contact?: string;
  emergencyStatus: string;
  snapshot?: boolean;
  location: GPSLocation | null;
};
export function useQrtTracking(id: string) {
  const [state, set] = useState<{
    id: string;
    data: Tracking | null;
    error: string;
    ended: boolean;
  }>({ id: "", data: null, error: "", ended: false });
  const [connected, online] = useState(false),
    [now, tick] = useState(Date.now());
  useEffect(() => {
    if (!id) return;
    let active = true,
      inFlight = false,
      queued = false,
      sequence = 0,
      retry: ReturnType<typeof setTimeout> | undefined;
    let socket: WebSocket | undefined;
    const refresh = async () => {
      if (inFlight) {
        queued = true;
        return;
      }
      inFlight = true;
      const request = ++sequence;
      try {
        const data: Tracking = await staffRequest(
          `/tracking/${encodeURIComponent(id)}/latest`,
          { signal: AbortSignal.timeout(12000) },
        );
        if (active && request === sequence)
          set({ id, data, error: "", ended: false });
      } catch (error) {
        if (!active || request !== sequence) return;
        const status = (error as { status?: number }).status;
        const ended = [401, 403, 404].includes(status || 0);
        set((previous) => ({
          id,
          data: ended || previous.id !== id ? null : previous.data,
          ended,
          error: ended
            ? "Location access has ended. Refresh assignments or sign in again."
            : "Connection lost. Showing the last received location.",
        }));
      } finally {
        inFlight = false;
        if (active && queued) {
          queued = false;
          void refresh();
        }
      }
    };
    const connect = () => {
      if (!active) return;
      socket = openTrackingSocket(
        (event) => {
          if (event.type === "connected" || event.sosId === id) void refresh();
        },
        (value) => {
          if (!active) return;
          online(value);
          if (!value) retry = setTimeout(connect, 3000);
        },
      );
    };
    online(false);
    void refresh();
    connect();
    const poll = setInterval(refresh, 5000),
      clock = setInterval(() => tick(Date.now()), 1000);
    return () => {
      active = false;
      clearInterval(poll);
      clearInterval(clock);
      clearTimeout(retry);
      socket?.close();
    };
  }, [id]);
  const data = state.id === id ? state.data : null;
  const stamp = parseTime(data?.location?.received_at);
  const age = Number.isFinite(stamp)
    ? Math.max(0, Math.floor((now - stamp) / 1000))
    : null;
  const status =
    !data?.location ||
    state.error ||
    data.snapshot ||
    !connected ||
    age === null ||
    age > 90
      ? "OFFLINE"
      : age > 30
        ? "STALE"
        : "LIVE";
  return {
    data,
    connected,
    age,
    status,
    error: state.id === id ? state.error : "",
    ended: state.id === id && state.ended,
    loading: state.id !== id,
  };
}
