import { useEffect, useState } from 'react';
import { BarChart3, Clock, PieChart, Shield } from 'lucide-react';
import { staffRequest } from '../../api/client';

type Analytics = {
  comparisons?: { area: string; at: string; before: number; after: number; complete: boolean }[];
  trends: [string, number][];
  areas: [string, number][];
  closed: number;
  total: number;
  dated: number;
  period: string;
  timezone: string;
  categories: { label: string; count: number }[];
  hours: { hour: number; count: number }[];
  response: {
    assignments: number;
    resolved: number;
    arrivalSamples: number;
    averageArrivalMinutes: number | null;
  };
};

export function SafetyAnalyticsHub() {
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState('');
  const [query, filter] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    setData(null);
    staffRequest('/analytics/charts' + (query ? '?' + query : ''))
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load analytics');
      });
    return () => {
      active = false;
    };
  }, [revision, query]);

  if (error) {
    return (
      <div role="alert" className="loading-surface">
        <p>{error}</p>
        <button onClick={() => setRevision((n) => n + 1)}>Retry</button>
      </div>
    );
  }
  if (!data) return <p role="status">Loading analytics…</p>;

  const peak = data.hours.reduce((a, b) => (b.count > a.count ? b : a), data.hours[0]);
  const maxCategory = Math.max(1, ...data.categories.map((category) => category.count));
  const maxHour = Math.max(1, peak?.count || 0);
  const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
  const metrics = [
    { label: 'Reported incidents', value: String(data.total), detail: 'Visible incident records' },
    {
      label: 'Average QRT arrival',
      value:
        data.response.averageArrivalMinutes === null
          ? '—'
          : `${data.response.averageArrivalMinutes.toFixed(1)} min`,
      detail: `${data.response.arrivalSamples} timed arrivals`,
    },
    {
      label: 'Resolved assignments',
      value: `${data.response.resolved} / ${data.response.assignments}`,
      detail: 'Matching QRT records',
    },
  ];

  return (
    <div className="space-y-8">
      <form
        className="safety-row"
        onSubmit={(e) => {
          e.preventDefault();
          filter(new URLSearchParams(new FormData(e.currentTarget) as any).toString());
        }}
      >
        {['from', 'to', 'category', 'area', 'severity'].map((key, i) => (
          <label key={key} className="grid text-sm capitalize">
            {key}
            <input
              defaultValue={new URLSearchParams(query).get(key) || ''}
              name={key}
              type={i < 2 ? 'date' : 'search'}
            />
          </label>
        ))}
        <button>Apply filters</button>
        <button type="reset" onClick={() => filter('')}>
          All time
        </button>
      </form>
      <p>
        {data.total
          ? Math.round((data.closed * 100) / data.total) + '% of reports resolved'
          : 'No matching reports'}{' '}
        · Response times use assigned-to-arrived records. Security and System Admin also see SOS responses
        when filtering only by date.
      </p>
      {[
        ['Daily reports', data.trends],
        ['Reports by area', data.areas],
      ].map(([label, rows]: any) => (
        <section className="safety-panel" key={label}>
          <h2>{label}</h2>
          {rows.length ? (
            <>
              <p>Highest count · {[...rows].sort((a, b) => b[1] - a[1])[0].join(' · ')}</p>
              {rows.map(([name, n]: [string, number]) => (
                <label key={name} className="grid gap-1">
                  {name} · {n}
                  <meter className="w-full" value={n} max={data.total} />
                </label>
              ))}
            </>
          ) : (
            <p>No records for this period.</p>
          )}
        </section>
      ))}
      <div className="bg-sand-100 border border-sand-300 rounded-xl px-4 py-3 text-sm text-espresso-700 flex flex-wrap justify-between gap-2">
        <span>Source · Incident and QRT assignment records</span>
        <span>
          {data.period} · {data.timezone}
        </span>
        <button
          className="font-bold underline"
          onClick={() => {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(
              new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
            );
            link.download = 'suraksha-analytics.json';
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
          }}
        >
          Export JSON
        </button>
        <button onClick={() => setRevision((n) => n + 1)} className="font-bold underline">
          Refresh
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="bg-white p-6 rounded-3xl border border-sand-300 shadow-warm-sm space-y-2"
          >
            <h3 className="text-sm font-semibold text-espresso-600">{metric.label}</h3>
            <p className="text-3xl font-bold text-espresso-900">{metric.value}</p>
            <p className="text-xs text-espresso-500">{metric.detail}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <section className="bg-white p-6 rounded-3xl border border-sand-300 shadow-warm-sm space-y-5">
          <h3 className="text-xl font-bold flex items-center gap-2">
            <PieChart size={20} /> Category Breakdown
          </h3>
          {data.categories.length ? (
            <>
              <p className="text-sm font-semibold">
                {data.categories[0].label} leads with {data.categories[0].count} reports
              </p>
              {data.categories.map((item) => (
                <div key={item.label} className="space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span>{item.label}</span>
                    <strong>
                      {item.count} · {Math.round((item.count / data.total) * 100)}%
                    </strong>
                  </div>
                  <div className="h-2.5 bg-sand-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-terracotta-500 rounded-full"
                      style={{ width: `${(item.count / maxCategory) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </>
          ) : (
            <p>No visible incident reports yet.</p>
          )}
        </section>
        <section className="bg-white p-6 rounded-3xl border border-sand-300 shadow-warm-sm space-y-5">
          <h3 className="text-xl font-bold flex items-center gap-2">
            <BarChart3 size={20} /> Incident Hours
          </h3>
          {data.dated ? (
            <>
              <p className="text-sm font-semibold">
                Highest count at {hourLabel(peak.hour)} UTC · {peak.count} reports
              </p>
              <div className="grid grid-cols-6 gap-2">
                {data.hours.map((item) => (
                  <div key={item.hour} className="text-xs space-y-1">
                    <span>{hourLabel(item.hour)}</span>
                    <strong className="block">{item.count}</strong>
                    <div className="h-2 bg-sand-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-terracotta-500"
                        style={{ width: `${(item.count / maxHour) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-espresso-500">
                Grouped by record creation time in UTC. {data.dated} of {data.total} records have a usable
                timestamp.
              </p>
            </>
          ) : (
            <p>No incident timestamps available.</p>
          )}
        </section>
      </div>
      <section className="safety-panel">
        <h2>Before and after maintenance</h2>
        <p>
          Filtered reports at the same named location in the 30 days either side of completion. Partial
          periods can undercount reports.
        </p>
        {data.comparisons?.length ? (
          data.comparisons.map((c, i) => (
            <p key={i}>
              {c.area} · {c.at} UTC · {c.before} before → {c.after} after{' '}
              {c.complete ? '' : '(follow-up ongoing)'}
            </p>
          ))
        ) : (
          <p>Not enough linked maintenance and report records.</p>
        )}
      </section>
      <section className="bg-sand-200 p-6 rounded-3xl border border-sand-300 space-y-3">
        <h3 className="text-xl font-bold flex items-center gap-2">
          <Shield size={20} /> Response records
        </h3>
        <p className="text-sm flex items-center gap-2">
          <Clock size={16} /> Arrival time measures assignment to arrival using recorded status timestamps.
        </p>
        <p className="text-sm">
          {data.response.assignments} linked assignments · {data.response.resolved} resolved ·{' '}
          {data.response.arrivalSamples} with valid arrival timing
        </p>
      </section>
    </div>
  );
}
