import React from 'react';
import { BarChart3, TrendingUp, Shield, Clock, Map, PieChart, ArrowDown, ArrowUp } from 'lucide-react';
import { TiltCard } from '../motion/TiltCard';

export const SafetyAnalyticsHub: React.FC = () => {
  const categoryBreakdown = [
    { label: 'Unsafe Infrastructure / Dark Spot', count: 42, pct: 35, color: 'bg-terracotta-500' },
    { label: 'Personal safety reports', count: 28, pct: 23, color: 'bg-crimson-500' },
    { label: 'Stalking & Following', count: 21, pct: 17, color: 'bg-ochre-500' },
    { label: 'Cyber Harassment / Threats', count: 18, pct: 15, color: 'bg-espresso-700' },
    { label: 'Bullying & Ragging', count: 11, pct: 10, color: 'bg-emerald-500' },
  ];

  const peakRiskHours = [
    { hour: '18:00 - 20:00', risk: 'Medium', incidents: 14, bar: 45 },
    { hour: '20:00 - 22:00', risk: 'High', incidents: 38, bar: 90 },
    { hour: '22:00 - 00:00', risk: 'Critical', incidents: 42, bar: 100 },
    { hour: '00:00 - 02:00', risk: 'High', incidents: 24, bar: 65 },
    { hour: '02:00 - 06:00', risk: 'Low', incidents: 6, bar: 20 },
  ];
  const maxCategoryCount = Math.max(...categoryBreakdown.map(item => item.count));
  const maxHourlyIncidents = Math.max(...peakRiskHours.map(item => item.incidents));
  const categoryTotal = categoryBreakdown.reduce((total, item) => total + item.count, 0);
  const hourlyTotal = peakRiskHours.reduce((total, item) => total + item.incidents, 0);
  const leadingCategory = categoryBreakdown.reduce((highest, item) => item.count > highest.count ? item : highest);
  const peakHour = peakRiskHours.reduce((highest, item) => item.incidents > highest.incidents ? item : highest);

  return (
    <div className="space-y-8">
      <p className="rounded-xl border border-sand-300 p-4 text-sm text-espresso-700">Illustrative analytics: these charts and performance figures use sample values. Use verified campus data before making operational decisions.</p>
      {/* Executive Metrics Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <TiltCard>
          <div className="bg-white p-6 rounded-3xl border border-sand-300 shadow-warm-sm space-y-2">
            <div className="flex items-center justify-between text-xs text-espresso-500 font-semibold">
              <span>Avg Resolution Velocity</span>
              <Clock className="w-4 h-4 text-terracotta-500" />
            </div>
            <div className="font-serif font-bold text-4xl text-espresso-900">1.8 <span className="text-xl text-espresso-400">Hours</span></div>
            <div className="text-xs text-emerald-700 font-bold flex items-center gap-1">
              <ArrowDown className="w-3.5 h-3.5" /> 34% Faster than SLA Mandate
            </div>
          </div>
        </TiltCard>

        <TiltCard>
          <div className="bg-white p-6 rounded-3xl border border-sand-300 shadow-warm-sm space-y-2">
            <div className="flex items-center justify-between text-xs text-espresso-500 font-semibold">
              <span>SLA Compliance Rate</span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="font-serif font-bold text-4xl text-espresso-900">98.4%</div>
            <div className="text-xs text-emerald-700 font-bold flex items-center gap-1">
              <ArrowUp className="w-3.5 h-3.5" /> +1.2% this quarter
            </div>
          </div>
        </TiltCard>

        <TiltCard>
          <div className="bg-white p-6 rounded-3xl border border-sand-300 shadow-warm-sm space-y-2">
            <div className="flex items-center justify-between text-xs text-espresso-500 font-semibold">
              <span>Preventive Patrol Efficacy</span>
              <Shield className="w-4 h-4 text-terracotta-500" />
            </div>
            <div className="font-serif font-bold text-4xl text-espresso-900">92%</div>
            <div className="text-xs text-espresso-500 font-medium">Recidivism Rate: 0.02%</div>
          </div>
        </TiltCard>
      </div>

      {/* Category Breakdown & Animated Peak Hours Chart */}
      <div className="bg-sand-100 border border-sand-300 rounded-xl px-4 py-3 text-xs text-espresso-700 space-y-1">
        <p><span className="font-bold">Source:</span> frontend sample data · <span className="font-bold">Reporting period:</span> unspecified</p>
        <p>These charts use separate sample summaries: categories total {categoryTotal} cases; time windows total {hourlyTotal} incidents. They are not linked records or directly comparable totals.</p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Category Breakdown */}
        <div className="bg-white p-6 rounded-3xl border border-sand-300 shadow-warm-sm space-y-5">
          <h3 className="font-serif text-xl font-bold text-espresso-900 flex items-center gap-2">
            <PieChart className="w-5 h-5 text-terracotta-500" /> Category Breakdown
          </h3>
          <div className="border-l-4 border-terracotta-500 bg-sand-100 rounded-r-lg px-4 py-3">
            <p className="text-sm font-semibold text-espresso-900">Dark spots account for the largest share of reports</p>
            <p className="text-xs text-espresso-600 mt-1">{leadingCategory.count} cases · {leadingCategory.pct}% of reported cases</p>
          </div>

          <div className="space-y-4">
            {categoryBreakdown.map((item, idx) => (
              <div key={idx} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-3 items-center text-xs">
                <span className="font-mono text-espresso-400">{String(idx + 1).padStart(2, '0')}</span>
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 font-semibold text-espresso-800">
                    <span>{item.label}</span>
                    <span className="font-mono whitespace-nowrap text-espresso-700">{item.count} <span className="text-espresso-400">/ {item.pct}%</span></span>
                  </div>
                  <div className="w-full h-2.5 bg-sand-100 rounded-full overflow-hidden" role="img" aria-label={`${item.label}: ${item.count} cases, ${item.pct}% of reports`}>
                    <div className={`h-full ${item.color} rounded-full transition-all duration-700`} style={{ width: `${item.count / maxCategoryCount * 100}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Peak Risk Hours Matrix */}
        <div className="bg-white p-6 rounded-3xl border border-sand-300 shadow-warm-sm space-y-5">
          <h3 className="font-serif text-xl font-bold text-espresso-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-terracotta-500" /> Peak Hour Risk Distribution
          </h3>
          <div className="border-l-4 border-crimson-500 bg-crimson-100 rounded-r-lg px-4 py-3">
            <p className="text-sm font-semibold text-espresso-900">Incidents peak between 22:00 and midnight</p>
            <p className="text-xs text-espresso-600 mt-1">{peakHour.incidents} incidents · {peakHour.risk.toLowerCase()} risk</p>
          </div>

          <div className="space-y-4">
            {peakRiskHours.map((ph, idx) => (
              <div key={idx} className="space-y-2 text-xs">
                <div className="flex justify-between font-semibold text-espresso-800">
                  <span>{ph.hour}</span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded ${
                      ph.risk === 'Critical'
                        ? 'bg-crimson-100 text-crimson-700'
                        : ph.risk === 'High'
                        ? 'bg-ochre-100 text-ochre-800'
                        : 'bg-sand-100 text-espresso-700'
                    }`}
                  >
                    {ph.incidents} incidents · {ph.risk}
                  </span>
                </div>
                <div className="w-full h-2.5 bg-sand-100 rounded-full overflow-hidden" role="img" aria-label={`${ph.hour}: ${ph.incidents} incidents, ${ph.risk} risk`}>
                  <div
                    className={`h-full rounded-full transition-all duration-700 ${
                      ph.risk === 'Critical' ? 'bg-crimson-500' : ph.risk === 'High' ? 'bg-ochre-500' : 'bg-terracotta-500'
                    }`}
                    style={{ width: `${ph.incidents / maxHourlyIncidents * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Before/After Preventive Measure Impact Evaluation */}
      <div className="bg-sand-200 p-6 md:p-8 rounded-3xl border border-sand-300 shadow-warm-md space-y-6">
        <h3 className="font-serif text-2xl font-bold text-espresso-900">Preventive Measure Impact Evaluation (Before vs After)</h3>
        <p className="text-sm text-espresso-600">North Library Pathway · July 2026 before solar patrol and light installation → August 2026 after</p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { label: 'Incident reports', before: '14', after: '1', unit: 'in 30 days', change: '93% fewer', improvement: 'down' },
            { label: 'Average QRT arrival', before: '8.5', after: '1.5', unit: 'minutes', change: '82% faster', improvement: 'down' },
            { label: 'Safety perception', before: '38', after: '94', unit: 'out of 100', change: '147% higher', improvement: 'up' },
          ].map(metric => (
            <div key={metric.label} className="bg-white p-5 rounded-2xl border border-sand-300 shadow-warm-sm">
              <h4 className="text-sm font-bold text-espresso-900">{metric.label}</h4>
              <div className="mt-4 flex items-end justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-espresso-500">Before · July</p>
                  <p className="mt-1 text-2xl font-bold text-espresso-500">{metric.before}</p>
                </div>
                <span aria-hidden="true" className="text-espresso-400 pb-1">→</span>
                <div className="text-right">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">After · August</p>
                  <p className="mt-1 text-3xl font-bold text-espresso-900">{metric.after}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-sand-200 pt-3 text-xs">
                <span className="text-espresso-500">{metric.unit}</span>
                <span className="font-bold text-emerald-700 flex items-center gap-1">
                  {metric.improvement === 'down' ? <ArrowDown className="w-3.5 h-3.5" /> : <ArrowUp className="w-3.5 h-3.5" />}
                  {metric.change}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
