import { useState } from 'react';
import { apiCreateIncident } from '../../api/client';

const categories = [
  'General safety concern',
  'Stalking & Following',
  'Physical Assault',
  'Verbal Harassment & Intimidation',
  'Cyber Harassment & Threats',
  'Bullying & Ragging',
  'Unsafe Infrastructure / Dark Spot',
  'Suspicious Activity / Trespass',
  'Domestic / Personal Safety',
];

export function IncidentReportWizard({ onComplete }: { onComplete: () => void }) {
  const [reference, setReference] = useState(''),
    [busy, wait] = useState(false),
    [error, warn] = useState('');
  const [anonymous, hide] = useState(false);
  if (reference)
    return (
      <section className="safety-panel">
        <h2 role="status">Report received</h2>
        <p>Save your reference · {reference}</p>
        {anonymous && <p>This report will not appear in your account history.</p>}
        <button onClick={onComplete}>Return to dashboard</button>
      </section>
    );
  return (
    <form
      className="safety-panel"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const fields = new FormData(e.currentTarget);
        const read = (name: string) => String(fields.get(name) || '').trim();
        wait(true);
        warn('');
        const result = await apiCreateIncident({
          category: read('category'),
          location: read('area'),
          severity: read('severity'),
          description: read('description'),
          anonymous,
        });
        wait(false);
        if (result.success) setReference(result.incident.id);
        else warn(result.error || 'Could not submit your report.');
      }}
    >
      <h2>Report an incident</h2>
      <p>For urgent help, use SOS. This form sends a report for review.</p>
      <div className="safety-row">
        <label>
          Category{' '}
          <select name="category">
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Severity{' '}
          <select name="severity">
            {['Unrated', 'Low', 'Medium', 'High', 'Critical'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Building or area
        <input name="area" required maxLength={200} />
      </label>
      <label>
        What happened?
        <textarea
          name="description"
          className="block w-full rounded-xl border p-3 mt-2"
          rows={5}
          maxLength={10000}
          required
          placeholder="Include when it happened and any details you remember."
        />
      </label>
      <label>
        Report visibility{' '}
        <select
          value={anonymous ? 'anonymous' : 'linked'}
          onChange={(e) => hide(e.target.value === 'anonymous')}
        >
          <option value="linked">Link to my account</option>
          <option value="anonymous">Anonymous</option>
        </select>
      </label>
      {anonymous && (
        <p>
          Your account ID will be omitted from the report. Leave identifying details out of your description.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="safety-row">
        <button className="primary-action" disabled={busy}>
          {busy ? 'Submitting…' : 'Submit incident report'}
        </button>
        <button type="button" disabled={busy} onClick={onComplete}>
          Cancel
        </button>
      </div>
    </form>
  );
}
