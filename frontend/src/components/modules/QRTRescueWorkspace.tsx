import { useEffect, useRef, useState } from "react";
import { MapPin, Navigation, Phone, Bell, Users } from "lucide-react";
import { staffRequest } from "../../api/client";
import { AgnesRescuePanel } from "./AgnesRescuePanel";
import { RescueMap } from "./RescueMap";
import { useQrtTracking } from "./useQrtTracking";
import {
  Assignment,
  Fix,
  RescuePlan,
  RescueRoute,
  responseLabels,
  parseTime,
} from "./rescueTypes";
const next: Record<string, string[]> = {
  assigned: ["accepted", "rejected"],
  accepted: ["en_route"],
  en_route: ["arrived"],
  arrived: ["resolved"],
};
const actionLabels: Record<string, string> = {
  accepted: "Accept assignment",
  rejected: "Reject assignment",
  en_route: "Start en route",
  arrived: "Mark arrived",
  resolved: "Resolve SOS",
};
export function QRTRescueWorkspace({
  assignment,
  update,
  pending,
  reload,
}: {
  assignment: Assignment;
  update: (id: string, status: string) => Promise<void>;
  pending: boolean;
  reload: () => Promise<void>;
}) {
  const tracking = useQrtTracking(assignment.emergency_id);
  const [origin, setOrigin] = useState<Fix>(),
    [sharing, share] = useState(false),
    [gpsError, gpsWarn] = useState("");
  const [plan, setPlan] = useState<RescuePlan | null>(null),
    [route, setRoute] = useState<RescueRoute>();
  const [note, setNote] = useState(""),
    [noteBusy, saveNote] = useState(false),
    [message, say] = useState("");
  const [dispatchBusy, setDispatchBusy] = useState(false);
  const location = tracking.data?.location || null;
  const locationHeading =
    tracking.status === "LIVE" ? "Current location" : "Last known location";
  const ended = tracking.ended;
  const lastShared = useRef(0);
  useEffect(() => {
    if (!sharing || ended) return;
    if (!navigator.geolocation) {
      gpsWarn(
        "GPS is unavailable in this browser. Use a supported device or contact dispatch.",
      );
      return;
    }
    let active = true;
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        if (!active) return;
        const fix = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        };
        setOrigin(fix);
        gpsWarn("");
        if (Date.now() - lastShared.current >= 5000) {
          lastShared.current = Date.now();
          void staffRequest("/assignments/position", {
            method: "PUT",
            body: JSON.stringify({ ...fix, consent: true }),
          }).catch(() => {
            if (active)
              gpsWarn(
                "Your position could not reach dispatch. Check your connection.",
              );
          });
        }
      },
      (error) => {
        if (active)
          gpsWarn(
            error.code === 1
              ? "GPS permission denied. Allow location in browser settings to calculate your route."
              : "Your GPS is unavailable. Check device location settings and retry.",
          );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 },
    );
    return () => {
      active = false;
      navigator.geolocation.clearWatch(watch);
      void staffRequest("/assignments/position", {
        method: "PUT",
        body: JSON.stringify({ consent: false }),
      }).catch(() => {});
    };
  }, [sharing, ended]);
  const moved =
    !!plan?.location &&
    !!location &&
    (plan.location.latitude !== location.latitude ||
      plan.location.longitude !== location.longitude);
  async function submitNote(event: React.FormEvent) {
    event.preventDefault();
    saveNote(true);
    say("");
    try {
      await staffRequest(`/assignments/${assignment.id}/notes`, {
        method: "POST",
        body: JSON.stringify({ note }),
      });
      setNote("");
      say("Response note saved.");
      await reload();
    } catch (error) {
      say(error instanceof Error ? error.message : "Unable to save note.");
    } finally {
      saveNote(false);
    }
  }
  async function dispatchAction(action: "notify_dispatch" | "request_backup") {
    setDispatchBusy(true);
    say("");
    try {
      await staffRequest(`/assignments/${assignment.id}/dispatch-request`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      say(action === "request_backup" ? "Backup request sent to dispatch." : "Dispatch notified.");
      await reload();
    } catch (error) {
      say(error instanceof Error ? error.message : "Unable to contact dispatch.");
    } finally {
      setDispatchBusy(false);
    }
  }
  if (ended)
    return (
      <div className="qr-panel">
        <h3>Assignment access ended</h3>
        <p role="status">{tracking.error}</p>
        <button onClick={() => void reload()}>Refresh assignments</button>
      </div>
    );
  return (
    <>
      <section className="qr-panel qr-live" aria-label="Selected SOS workspace">
        <header className="qr-live-heading">
          <div>
            <span className="qr-eyebrow">
              Assigned SOS · {assignment.emergency_id}
            </span>
            <h3>
              {tracking.data?.name ||
                assignment.emergency.user_name ||
                "Person needing help"}
            </h3>
          </div>
          <span
            className={
              "qr-badge " + (tracking.status === "LIVE" ? "qr-live-badge" : "")
            }
          >
            {tracking.status}
          </span>
        </header>
        <p className="qr-subline">
          <MapPin size={16} aria-hidden="true" />
          {assignment.emergency.location_name || "Location not provided"} ·{" "}
          {responseLabels[assignment.status]}
        </p>
        <p className="qr-connection" role="status">
          {tracking.connected
            ? "● Live connection"
            : "○ Reconnecting · automatic refresh continues"}
          {tracking.error ? ` · ${tracking.error}` : ""}
        </p>
        <div className="qr-gps-control">
          <Navigation size={18} aria-hidden="true" />
          <div>
            <strong>Responder GPS</strong>
            <p>
              Share your position with dispatch during this assignment to
              calculate a route.
            </p>
          </div>
          <button
            type="button"
            aria-pressed={sharing}
            onClick={() => {
              share(!sharing);
              if (sharing) setOrigin(undefined);
            }}
          >
            {sharing ? "Stop sharing GPS" : "Enable responder GPS"}
          </button>
        </div>
        {gpsError && (
          <p className="qr-warning" role="status">
            {gpsError}
          </p>
        )}
        {location ? (
          <>
            <RescueMap
              location={location}
              live={tracking.status === "LIVE"}
              origin={origin}
              route={moved ? undefined : route}
              plan={plan}
            />
            <div className="qr-location-info">
              <strong>{locationHeading}</strong>
              <p>
                {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}
                {location.accuracy != null
                  ? ` · Accuracy ±${Math.round(location.accuracy)} m`
                  : " · Accuracy unavailable"}
              </p>
              <p>
                Updated{" "}
                {Number.isFinite(parseTime(location.received_at))
                  ? new Date(parseTime(location.received_at)).toLocaleString()
                  : "unknown"}{" "}
                · {tracking.age ?? "unknown"} seconds ago
              </p>
            </div>
          </>
        ) : (
          <div className="qr-empty-map" role="status">
            <MapPin size={28} aria-hidden="true" />
            <strong>
              {tracking.loading
                ? "Loading SOS location…"
                : "Waiting for a GPS fix"}
            </strong>
            <p>
              The map will appear when the person’s device sends coordinates.
              Confirm their location with dispatch.
            </p>
          </div>
        )}
        <div className="qr-person-details">
          <span>
            Person ID ·{" "}
            {tracking.data?.userId ||
              assignment.emergency.user_id ||
              "Not provided"}
          </span>
          <span>
            Emergency ·{" "}
            {tracking.data?.emergencyStatus || assignment.sos_status}
          </span>
          {tracking.data?.contact && (
            <span>Authorized contact · {tracking.data.contact}</span>
          )}
        </div>
        {route && !moved && (
          <p className="qr-route-summary" role="status">
            Agnes route · {(route.distanceMeters / 1000).toFixed(1)} km · {Math.ceil(route.durationSeconds / 60)} min ETA · {route.hazardIds.length} mapped hazards nearby
          </p>
        )}
        {origin && <p className="qr-responder-fix">Your location · {origin.latitude.toFixed(6)}, {origin.longitude.toFixed(6)} · Accuracy ±{Math.round(origin.accuracy ?? 0)} m</p>}
        <div className="qr-contact-actions" aria-label="Emergency contact and dispatch actions">
          {/^\+?[0-9][0-9\s()-]{5,}$/.test(tracking.data?.contact || "") ? (
            <a href={`tel:${tracking.data!.contact!.replace(/[^+\d]/g, "")}`}><Phone size={16} aria-hidden="true" /> Call person</a>
          ) : <span>Call unavailable · no authorized phone number</span>}
          <button type="button" disabled={dispatchBusy} onClick={() => void dispatchAction("notify_dispatch")}><Bell size={16} aria-hidden="true" /> Notify dispatch</button>
          <button type="button" disabled={dispatchBusy} onClick={() => void dispatchAction("request_backup")}><Users size={16} aria-hidden="true" /> Request backup</button>
        </div>
        <div className="qr-response">
          <ol className="qr-timeline" aria-label="Response stages">
            {["assigned", "accepted", "en_route", "arrived", "resolved"].map(
              (stage, index, list) => (
                <li
                  key={stage}
                  aria-current={
                    stage === assignment.status ? "step" : undefined
                  }
                  className={
                    index <= list.indexOf(assignment.status) ? "done" : ""
                  }
                >
                  {responseLabels[stage]}
                </li>
              ),
            )}
          </ol>
          <div className="qr-actions">
            {(next[assignment.status] || []).map((status) => (
              <button
                type="button"
                className={status === "rejected" ? "" : "qr-primary"}
                key={status}
                disabled={pending}
                onClick={() => {
                  if (
                    status !== "resolved" ||
                    window.confirm(
                      "Resolve this SOS and stop location sharing?",
                    )
                  )
                    void update(assignment.id, status);
                }}
              >
                {pending ? "Saving…" : actionLabels[status]}
              </button>
            ))}
          </div>
        </div>
        <form onSubmit={submitNote} className="qr-note-form">
          <label className="qr-field">
            Response note
            <textarea
              maxLength={1000}
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required
              disabled={noteBusy}
            />
          </label>
          <button type="submit" disabled={noteBusy || !note.trim()}>
            {noteBusy ? "Saving…" : "Save response note"}
          </button>
        </form>
        {message && <p role="status">{message}</p>}
        <details className="qr-history">
          <summary>Response and plan history</summary>
          <ol>
            {assignment.history.map((event, i) => (
              <li key={`s-${i}`}>
                {responseLabels[event.status] || event.status} ·{" "}
                {new Date(parseTime(event.at)).toLocaleString()}
              </li>
            ))}
            {assignment.responseEvents?.map((event, i) => (
              <li key={`e-${i}`}>
                {event.action.replace(/_/g, " ")} · {event.note} ·{" "}
                {new Date(parseTime(event.at)).toLocaleString()}
              </li>
            ))}
          </ol>
        </details>
      </section>
      <AgnesRescuePanel
        sosId={assignment.emergency_id}
        origin={origin}
        location={location}
        onPlan={(value, selected) => {
          setPlan(value);
          setRoute(selected);
        }}
      />
    </>
  );
}
