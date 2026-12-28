import { useCallback, useEffect, useRef, useState } from "react";
import { Radio, RefreshCw, Sparkles } from "lucide-react";
import { staffRequest } from "../../api/client";
import { QRTRescueWorkspace } from "./QRTRescueWorkspace";
import { Assignment, closedAssignment, responseLabels } from "./rescueTypes";
import "./qrtRescue.css";

export function QRTResponderDashboard() {
  const [assignments, setAssignments] = useState<Assignment[]>([]),
    [selected, select] = useState("");
  const [loading, wait] = useState(true),
    [error, say] = useState(""),
    [notice, announce] = useState("");
  const [pending, setPending] = useState("");
  const previous = useRef<Set<string> | null>(null),
    sequence = useRef(0),
    inFlight = useRef(0);
  const load = useCallback(async () => {
    ++inFlight.current;
    const request = ++sequence.current;
    try {
      const data = await staffRequest("/assignments", {
        signal: AbortSignal.timeout(12000),
      });
      if (request !== sequence.current) return;
      const list: Assignment[] = Array.isArray(data.assignments)
        ? data.assignments
        : [];
      const newAssignments = list.filter(
        (a) =>
          !closedAssignment(a) &&
          previous.current &&
          !previous.current.has(a.id),
      );
      if (newAssignments.length)
        announce(
          `${newAssignments.length} new SOS assignment${newAssignments.length > 1 ? "s" : ""}. Select it in the queue to respond.`,
        );
      previous.current = new Set(list.map((a) => a.id));
      setAssignments(list);
      say("");
    } catch (err) {
      if (request !== sequence.current) return;
      if ([401, 403].includes((err as { status?: number }).status || 0))
        setAssignments([]);
      say(
        err instanceof Error
          ? err.message
          : "Unable to load assignments. Check your connection.",
      );
    } finally {
      --inFlight.current;
      if (request === sequence.current) wait(false);
    }
  }, []);
  useEffect(() => {
    void load();
    const poll = setInterval(() => {
      if (!inFlight.current) void load();
    }, 5000);
    return () => {
      clearInterval(poll);
      ++sequence.current;
    };
  }, [load]);
  const active = assignments.filter((a) => !closedAssignment(a)),
    closed = assignments.filter(closedAssignment);
  const current = active.find((a) => a.id === selected) || active[0];
  async function update(id: string, status: string) {
    setPending(id);
    say("");
    try {
      await staffRequest(`/assignments/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      say(
        err instanceof Error
          ? err.message
          : "Unable to update response status.",
      );
    } finally {
      setPending("");
    }
  }
  return (
    <section className="qr-workspace" aria-label="QRT rescue workspace">
      <div className="qr-toolbar">
        <div>
          <h2>
            <Radio size={22} aria-hidden="true" /> Mission Control
          </h2>
          <p>Assigned SOS, live map, Agnes guidance and response actions.</p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          aria-label="Refresh assignments"
        >
          <RefreshCw size={17} aria-hidden="true" /> Refresh
        </button>
      </div>
      {error && (
        <p className="qr-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="qr-notice" role="status">
          {notice}
        </p>
      )}
      {loading && <p role="status">Loading your assignments…</p>}
      {!loading && !active.length && (
        <div className="qr-empty">
          <Radio size={28} aria-hidden="true" />
          <h3>No active assignments</h3>
          <p>
            New emergencies assigned by Security will appear here automatically.
          </p>
          <div className="qr-empty-planner">
            <h3><Sparkles size={19} aria-hidden="true" /> Agnes Rescue Planner</h3>
            <p>Select an assigned active SOS to open its live map and generate a rescue plan. The planner uses that incident's real location and is available to approved, assigned responders.</p>
          </div>
        </div>
      )}
      {active.length > 0 && (
        <div className="qr-grid">
          <aside className="qr-panel qr-queue" aria-label="Assigned SOS queue">
            <div className="qr-panel-title">
              <h3>Assigned SOS</h3>
              <span className="qr-badge">{active.length}</span>
            </div>
            {active.map((a) => (
              <button
                type="button"
                className={
                  "qr-queue-item" + (a.id === current?.id ? " selected" : "")
                }
                key={a.id}
                onClick={() => select(a.id)}
                aria-pressed={a.id === current?.id}
              >
                <span className="qr-eyebrow">{a.emergency_id}</span>
                <strong>
                  {a.emergency.user_name || "Person needing help"}
                </strong>
                <span>
                  {a.emergency.location_name || "GPS location pending"}
                </span>
                <small>{responseLabels[a.status]}</small>
              </button>
            ))}
          </aside>
          {current && (
            <QRTRescueWorkspace
              key={current.id}
              assignment={current}
              update={update}
              pending={pending === current.id}
              reload={load}
            />
          )}
        </div>
      )}
      {closed.length > 0 && (
        <details className="qr-panel qr-closed">
          <summary>Past assignments ({closed.length})</summary>
          <ul>
            {closed.map((a) => (
              <li key={a.id}>
                <strong>{a.emergency_id}</strong> ·{" "}
                {a.sos_status === "CANCELLED"
                  ? "Cancelled"
                  : responseLabels[a.status]}
                <span>Location access has ended.</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
