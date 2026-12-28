import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { staffRequest } from "../../api/client";
import { AgnesRescuePanel } from "./AgnesRescuePanel";
import type { Assignment } from "./rescueTypes";
import "./qrtRescue.css";

export function AgnesQrtPlanner() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    staffRequest("/assignments")
      .then((data) => setAssignments((data.assignments || []).filter((item: Assignment) => !["resolved", "rejected"].includes(item.status))))
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load assignments."));
  }, []);

  const current = assignments.find((item) => item.id === selected) || assignments[0];
  return (
    <section className="qr-agnes-page" aria-label="Agnes rescue planner">
      <div className="qr-toolbar">
        <div><h2><Sparkles size={22} aria-hidden="true" /> Agnes rescue planner</h2><p>Generate route advice for an SOS assigned to you.</p></div>
      </div>
      {error && <p className="qr-error" role="alert">{error}</p>}
      {!assignments.length && !error && <div className="qr-empty" role="status"><h3>No active SOS assignments</h3><p>Agnes becomes available when Security assigns an active emergency to your QRT account.</p></div>}
      {assignments.length > 0 && <div className="qr-agnes-page-grid">
        <aside className="qr-pane"><h3>Your assigned SOS</h3><div className="qr-incident-list">{assignments.map((item) => <button key={item.id} className={"qr-incident" + (current?.id === item.id ? " selected" : "")} onClick={() => setSelected(item.id)}><strong>{item.emergency.user_name}</strong><span>{item.emergency.location_name}</span><small>{item.status.replace("_", " ")}</small></button>)}</div></aside>
        {current && <AgnesRescuePanel sosId={current.emergency_id} location={typeof current.emergency.latitude === "number" && typeof current.emergency.longitude === "number" ? { latitude: current.emergency.latitude, longitude: current.emergency.longitude, accuracy: current.emergency.accuracy ?? null, received_at: new Date().toISOString() } : null} onPlan={() => undefined} />}
      </div>}
    </section>
  );
}

export default AgnesQrtPlanner;
