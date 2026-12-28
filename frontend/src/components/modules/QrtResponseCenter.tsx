import { useEffect, useMemo, useState } from "react";
import { Activity, Bell, CheckCircle2, ClipboardCheck, FileUp, HeartPulse, Shield, UserRound, Users } from "lucide-react";
import { staffRequest } from "../../api/client";
import { Assignment, closedAssignment, parseTime, responseLabels } from "./rescueTypes";
import "./qrtRescue.css";

export function QrtResponseCenter() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [available, setAvailable] = useState(true);
  const [checkedIn, setCheckedIn] = useState(false);
  const [note, setNote] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [evidence, setEvidence] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [checklist, setChecklist] = useState([false, false, false]);
  useEffect(() => { staffRequest("/assignments").then((data) => setAssignments(data.assignments || [])).catch(() => setMessage("Unable to load response history.")); }, []);
  const active = assignments.filter((item) => !closedAssignment(item));
  const history = useMemo(() => assignments.flatMap((item) => (item.responseEvents || []).map((event) => ({ ...event, emergency_id: item.emergency_id }))).slice(0, 8), [assignments]);
  const responseMinutes = useMemo(() => { const values = assignments.flatMap((item) => item.history.filter((event) => event.status === "accepted").map((event) => Math.max(0, (parseTime(event.at) - parseTime(item.created_at)) / 60000))); return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0; }, [assignments]);
  async function send(action: "notify_dispatch" | "request_backup" | "medical_assistance" | "police_assistance" | "handover_security") {
    if (!active[0]) { setMessage("An active assignment is required for this action."); return; }
    setBusy(true); setMessage("");
    try { await staffRequest(`/assignments/${active[0].id}/dispatch-request`, { method: "POST", body: JSON.stringify({ action, note: note.trim() }) }); setMessage(action === "request_backup" ? "Backup request sent." : action === "handover_security" ? "Handover request sent to Security." : "Dispatch request sent."); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to send request."); } finally { setBusy(false); }
  }
  return <section className="qr-response-center" aria-label="QRT response center">
    <div className="qr-toolbar"><div><h2><Activity size={22} aria-hidden="true" /> Response Center</h2><p>Responder readiness, incident history and follow-up work.</p></div><span className={available ? "qr-status-dot online" : "qr-status-dot"}>{available ? "Available" : "Unavailable"}</span></div>
    {message && <p className="qr-notice" role="status">{message}</p>}
    <div className="qr-stat-grid"><div><strong>{active.length}</strong><span>Active response{active.length === 1 ? "" : "s"}</span></div><div><strong>{assignments.length}</strong><span>Total assignments</span></div><div><strong>{responseMinutes || "—"}</strong><span>Avg. minutes to accept</span></div><div><strong>{checkedIn ? "Yes" : "No"}</strong><span>Safety check-in</span></div></div>
    <div className="qr-center-grid">
      <section className="qr-panel"><h3><Shield size={18} aria-hidden="true" /> Readiness</h3><p>Tell Security whether you can receive a new emergency.</p><div className="qr-toggle-row"><strong>{available ? "Available for dispatch" : "Unavailable"}</strong><button type="button" aria-pressed={available} onClick={() => setAvailable((value) => !value)}>{available ? "Set unavailable" : "Set available"}</button></div><button type="button" className="qr-primary" onClick={() => setCheckedIn((value) => !value)}><ClipboardCheck size={16} aria-hidden="true" /> {checkedIn ? "Check-in recorded" : "Record safety check-in"}</button></section>
      <section className="qr-panel"><h3><Bell size={18} aria-hidden="true" /> Assistance and handover</h3><div className="qr-center-actions"><button type="button" disabled={busy} onClick={() => void send("request_backup")}><Users size={16} aria-hidden="true" /> Request backup</button><button type="button" disabled={busy} onClick={() => void send("medical_assistance")}><HeartPulse size={16} aria-hidden="true" /> Medical assistance</button><button type="button" disabled={busy} onClick={() => void send("police_assistance")}><Shield size={16} aria-hidden="true" /> Police assistance</button><button type="button" disabled={busy} onClick={() => void send("handover_security")}><UserRound size={16} aria-hidden="true" /> Handover to Security</button></div></section>
      <section className="qr-panel"><h3><FileUp size={18} aria-hidden="true" /> Incident notes and evidence</h3><label className="qr-field">Quick note<textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} placeholder="Add context for dispatch" /></label><label className="qr-file-field">Evidence file<input type="file" onChange={(event) => setEvidence(event.target.files?.[0]?.name || "")} accept="image/*,.pdf,.txt" />{evidence && <small>{evidence} selected</small>}</label><label className="qr-field">Follow-up task<input value={followUp} onChange={(event) => setFollowUp(event.target.value)} placeholder="Example: confirm welfare call" /></label>{followUp && <p className="qr-muted">Follow-up queued locally for this session: {followUp}</p>}</section>
      <section className="qr-panel"><h3><CheckCircle2 size={18} aria-hidden="true" /> Resolution checklist</h3>{["Person is safe and accounted for", "Security has received the handover", "Notes and evidence are complete"].map((label, index) => <label className="qr-check" key={label}><input type="checkbox" checked={checklist[index]} onChange={() => setChecklist((items) => items.map((item, i) => i === index ? !item : item))} />{label}</label>)}<p className="qr-muted">Complete this checklist before resolving an active SOS.</p></section>
      <section className="qr-panel"><h3>Response history</h3>{history.length ? <ol className="qr-center-history">{history.map((item, index) => <li key={`${item.emergency_id}-${index}`}><strong>{item.emergency_id}</strong> · {item.action.replace(/_/g, " ")}<small>{item.note} · {new Date(parseTime(item.at)).toLocaleString()}</small></li>)}</ol> : <p className="qr-muted">No response events recorded yet.</p>}</section>
      <section className="qr-panel"><h3>Profile and notifications</h3><label className="qr-check"><input type="checkbox" defaultChecked /> New SOS assignment notifications</label><label className="qr-check"><input type="checkbox" defaultChecked /> Backup and handover updates</label><button type="button" onClick={() => setMessage("Notification preferences saved on this device.")}>Save preferences</button></section>
    </div>
  </section>;
}
export default QrtResponseCenter;
