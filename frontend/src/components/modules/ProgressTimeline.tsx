import { Check, CornerDownRight, X } from 'lucide-react';
import './progressTimeline.css';

type TimelineProps = {
  steps: Record<string, string | null>;
  status: string;
  branches: { unit: string; officer: string; at: string; rejected: string | null }[];
};

const stages = [
  ['triggered', 'Student SOS'],
  ['security_alert', 'Security Alert'],
  ['acknowledged', 'Acknowledged'],
  ['assigned', 'QRT Assigned'],
  ['accepted', 'Accepted'],
  ['en_route', 'En Route'],
  ['arrived', 'Arrived'],
  ['resolved', 'Resolved'],
];

const clock = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function Timestamp({ at }: { at?: string | null }) {
  if (!at || !Number.isFinite(Date.parse(at))) return <span>Time unknown</span>;
  const date = new Date(at);
  const full = date.toLocaleString();
  return <time dateTime={at} title={full} aria-label={full}>{clock.format(date)}</time>;
}

export function ProgressTimeline({ steps, status, branches }: TimelineProps) {
  const cancelled = status === 'cancelled';
  const ended = cancelled || status === 'resolved';
  const rejected = status === 'rejected';
  // Dispatch can skip acknowledgement and an officer can end a response early.
  // Neither a later milestone nor elapsed time confirms any missing stage.
  const latest = stages.reduce((last, [key], i) => steps[key] ? i : last, -1);
  const current = ended ? -1 : rejected ? 3 : latest;
  const path = cancelled
    ? [...stages.slice(0, latest + 1), ['cancelled', 'Cancelled']]
    : stages;
  const branchHistory = branches.length > 1 || branches.some(b => b.rejected);

  return (
    <div className="sos-timeline">
      <ol aria-label="SOS response timeline" className="sos-timeline-path">
        {path.map(([key, label], index) => {
          const active = index === current;
          const stopped = key === 'cancelled';
          const complete = !!steps[key] || (key === 'resolved' && status === 'resolved');
          const state = stopped ? 'stopped' : active ? 'current' : complete ? 'done'
            : index < latest || ended ? 'missing' : 'upcoming';
          const title = active && rejected ? 'Reassign QRT' : label;
          return (
            <li key={key} data-stage={state} aria-current={active ? 'step' : undefined}>
              {index < path.length - 1 && <span className="sos-timeline-link" aria-hidden="true" />}
              <span className="sos-timeline-node" aria-hidden="true">
                {state === 'done' ? <Check size={15} strokeWidth={3} /> :
                  stopped ? <X size={15} strokeWidth={3} /> : active ? <i /> : index + 1}
              </span>
              <span className="sos-timeline-title">
                {title}
                <span className="sr-only">{state === 'done' ? ', completed' : state === 'upcoming' ? ', upcoming' : ''}</span>
              </span>
              <span className="sos-timeline-time">
                {active && rejected ? 'Awaiting unit' : complete || stopped ? <Timestamp at={steps[key]} />
                  : state === 'missing' ? 'Unrecorded' : '—'}
              </span>
            </li>
          );
        })}
      </ol>
      {branchHistory && (
        <ol className="sos-timeline-branches" aria-label="QRT assignment changes">
          {branches.map((branch, index) => (
            <li key={index}>
              <CornerDownRight size={14} aria-hidden="true" />
              <span>
                {index ? 'Reassigned' : 'Assigned'} to <strong>{branch.unit}</strong> by {branch.officer}
                {' · '}<Timestamp at={branch.at} />
                {branch.rejected && <strong> · Rejected <Timestamp at={branch.rejected} /></strong>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
