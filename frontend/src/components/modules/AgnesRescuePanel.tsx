import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { staffRequest } from "../../api/client";
import type { GPSLocation } from "./LiveSOSMap";
import { Fix, RescuePlan, RescueRoute } from "./rescueTypes";
type Props = {
  sosId: string;
  origin?: Fix;
  location: GPSLocation | null;
  onPlan: (plan: RescuePlan | null, route?: RescueRoute) => void;
};
export function AgnesRescuePanel({ sosId, origin, location, onPlan }: Props) {
  const [open, show] = useState(false),
    [busy, wait] = useState(false),
    [error, say] = useState("");
  const [plan, setPlan] = useState<RescuePlan | null>(null),
    [routeId, selectRoute] = useState("");
  const [config, setConfig] = useState<{
    routingProvider: string;
    routeMode: string;
    aiConfigured: boolean;
  } | null>(null);
  const [routingConsent, consentRoute] = useState(false),
    [aiConsent, consentAi] = useState(false),
    [note, setNote] = useState("");
  const [message, announce] = useState("");
  const mounted = useRef(true);
  const loadConfig = async () => {
    try {
      const data = await staffRequest("/agnes/rescue-plan/config");
      if (mounted.current) {
        setConfig(data);
        say("");
      }
    } catch {
      if (mounted.current) say("Could not load planner settings. Retry below.");
    }
  };
  useEffect(() => {
    mounted.current = true;
    void loadConfig();
    return () => {
      mounted.current = false;
    };
  }, []);
  const route = plan?.routes.find((r) => r.id === routeId);
  const moved =
    !!plan?.location &&
    !!location &&
    (plan.location.latitude !== location.latitude ||
      plan.location.longitude !== location.longitude);
  const outdated =
    moved || (!!plan && Date.now() - Date.parse(plan.generatedAt) > 120000);
  useEffect(() => {
    if (moved) onPlan(plan, undefined);
  }, [moved]);
  async function generate() {
    show(true);
    wait(true);
    say("");
    announce("");
    try {
      const data = await staffRequest("/agnes/rescue-plan", {
        method: "POST",
        body: JSON.stringify({
          sosId,
          origin: origin || null,
          routingConsent,
          aiConsent,
        }),
      });
      if (!mounted.current) return;
      setPlan(data.plan);
      selectRoute(data.plan.routes[0]?.id || "");
      onPlan(data.plan, data.plan.routes[0]);
      announce(
        "Rescue plan generated. Review the current GPS and route warnings.",
      );
    } catch (err) {
      if (!mounted.current) return;
      const status = (err as { status?: number }).status;
      if ([401, 403, 404].includes(status || 0)) {
        setPlan(null);
        onPlan(null);
      }
      say(
        err instanceof Error
          ? err.message
          : "Unable to generate the rescue plan.",
      );
    } finally {
      if (mounted.current) wait(false);
    }
  }
  async function review(action: "accepted" | "revised") {
    if (!plan) return;
    wait(true);
    say("");
    announce("");
    try {
      const data = await staffRequest(`/agnes/rescue-plan/${plan.id}/review`, {
        method: "POST",
        body: JSON.stringify({ action, routeId, note }),
      });
      if (!mounted.current) return;
      const next = { ...plan, reviewStatus: data.reviewStatus };
      setPlan(next);
      onPlan(next, route);
      announce(
        action === "accepted"
          ? "Plan accepted. Your assignment status is unchanged."
          : "Revision recorded. Confirm your route with dispatch.",
      );
      setNote("");
    } catch (err) {
      if (mounted.current)
        say(err instanceof Error ? err.message : "Unable to save review.");
    } finally {
      if (mounted.current) wait(false);
    }
  }
  return (
    <aside className="qr-panel qr-agnes" aria-label="Agnes rescue planner">
      <div className="qr-panel-title">
        <Sparkles size={20} aria-hidden="true" />
        <h3>Agnes rescue planner</h3>
      </div>
      <p>GPS, mapped hazards and route advice for this assignment.</p>
      {!open && (
        <button type="button" className="qr-primary" onClick={() => show(true)}>
          Open Agnes Rescue Plan
        </button>
      )}
      {open && (
        <>
          {!config && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadConfig()}
            >
              Retry planner settings
            </button>
          )}
          <div className="qr-consent">
            <label>
              <input
                type="checkbox"
                checked={routingConsent}
                onChange={(e) => consentRoute(e.target.checked)}
                disabled={busy || !config}
              />
              Send my GPS and the SOS destination to{" "}
              {config?.routingProvider || "the routing provider"} for{" "}
              {config?.routeMode || "road"} directions.
            </label>
            {config?.aiConfigured && (
              <label>
                <input
                  type="checkbox"
                  checked={aiConsent}
                  onChange={(e) => consentAi(e.target.checked)}
                  disabled={busy}
                />
                Ask Agnes AI for advice using route metrics and hazard
                descriptions. Names, contacts and GPS are excluded.
              </label>
            )}
          </div>
          {!origin && (
            <p className="qr-hint">
              Enable responder GPS above the map to calculate directions.
            </p>
          )}
          <button
            type="button"
            className="qr-primary"
            disabled={busy}
            onClick={() => void generate()}
          >
            {busy
              ? "Working…"
              : plan
                ? "Refresh rescue plan"
                : "Generate rescue plan"}
          </button>
        </>
      )}
      {error && (
        <p className="qr-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="qr-hint">
          {message}
        </p>
      )}
      {plan && (
        <div className="qr-plan-content" aria-busy={busy}>
          <div className="qr-plan-stamp">
            <span className="qr-badge">{plan.reviewStatus}</span>
            <time dateTime={plan.generatedAt}>
              Generated {new Date(plan.generatedAt).toLocaleString()}
            </time>
          </div>
          <p>{plan.severity}</p>
          {outdated && (
            <p className="qr-warning" role="status">
              {moved
                ? "The person has moved."
                : "This plan is over two minutes old."}{" "}
              Refresh before accepting or following this route.
            </p>
          )}
          <div className="qr-advice">
            <strong>
              {plan.ai.status === "live"
                ? "Agnes AI advice"
                : plan.ai.status === "not_requested"
                  ? "Agnes AI not requested"
                  : "Agnes AI unavailable"}
            </strong>
            <p>{plan.ai.guidance || plan.ai.reason}</p>
          </div>
          {plan.warnings.length > 0 && (
            <div className="qr-warning">
              <strong>Before proceeding</strong>
              <ul>
                {plan.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {plan.routes.length ? (
            <>
              <label className="qr-field">
                Route comparison
                <select
                  value={routeId}
                  disabled={busy}
                  onChange={(e) => {
                    selectRoute(e.target.value);
                    onPlan(
                      plan,
                      moved
                        ? undefined
                        : plan.routes.find((r) => r.id === e.target.value),
                    );
                  }}
                >
                  {plan.routes.map((r, index) => (
                    <option key={r.id} value={r.id}>
                      {index === 0 ? "Recommended" : "Alternative"} ·{" "}
                      {r.distanceMeters} m · {Math.ceil(r.durationSeconds / 60)}{" "}
                      min · {r.hazardIds.length} mapped hazards
                    </option>
                  ))}
                </select>
              </label>
              {route && (
                <>
                  <div className="qr-metrics">
                    <p>
                      <strong>{route.distanceMeters} m</strong>
                      <span>Route distance</span>
                    </p>
                    <p>
                      <strong>
                        {Math.ceil(route.durationSeconds / 60)} min
                      </strong>
                      <span>Estimated · {plan.routeMode}</span>
                    </p>
                  </div>
                  <p>Mapped hazard score · {route.mappedHazardScore}/100</p>
                  <details>
                    <summary>How this recommendation is calculated</summary>
                    <p>
                      Fewest nearby mapped hazards first, then estimated travel
                      time. {plan.scoreExplanation}
                    </p>
                  </details>
                  <details>
                    <summary>Route instructions</summary>
                    <ol>
                      {route.instructions.map((step, index) => (
                        <li key={index}>
                          {step.text}
                          {step.distanceMeters != null
                            ? ` · ${step.distanceMeters} m`
                            : ""}
                        </li>
                      ))}
                    </ol>
                  </details>
                </>
              )}
            </>
          ) : (
            <p className="qr-hint">
              Route and ETA unavailable. Review the GPS and reports, or open
              external navigation.
            </p>
          )}
          <details>
            <summary>Mapped hazards ({plan.hazards.length})</summary>
            {plan.hazards.length ? (
              <ul>
                {plan.hazards.map((h) => (
                  <li key={h.id}>
                    {h.title} · {h.severity}
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                No open GPS hazards are recorded. Unreported hazards may exist.
              </p>
            )}
          </details>
          <details>
            <summary>Nearby verified safe zones / lit waypoints</summary>
            {plan.safeZones.length ? (
              <ul>
                {plan.safeZones.map((p) => (
                  <li key={p.id}>
                    {p.name} · {p.kind.replace(/_/g, " ")} · {p.distanceMeters}{" "}
                    m straight-line
                  </li>
                ))}
              </ul>
            ) : (
              <p>No verified nearby waypoints are recorded for this campus.</p>
            )}
          </details>
          <details>
            <summary>
              Other available QRT units ({plan.availableResponders.length})
            </summary>
            {plan.availableResponders.length ? (
              <ul>
                {plan.availableResponders.map((r) => (
                  <li key={r.id}>
                    {r.name} · {r.id}
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                No additional responders are available. Contact dispatch if
                assistance is needed.
              </p>
            )}
          </details>
          <label className="qr-field">
            Plan revision / review note
            <textarea
              maxLength={1000}
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={busy}
            />
          </label>
          <div className="qr-actions">
            <button
              type="button"
              disabled={busy || !route || outdated}
              onClick={() => void review("accepted")}
            >
              Accept plan
            </button>
            <button
              type="button"
              disabled={busy || !note.trim()}
              onClick={() => void review("revised")}
            >
              Record revision
            </button>
          </div>
          <small>
            Recommendations require your review. Only the response controls
            change the assignment.
          </small>
        </div>
      )}
    </aside>
  );
}
