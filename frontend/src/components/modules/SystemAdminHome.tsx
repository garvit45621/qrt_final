import { OperationsAdmin } from './CampusOperations';
import { useEffect, useState } from 'react';
import { FileWarning, MapPin, RefreshCw } from 'lucide-react';
import { staffRequest } from '../../api/client';

type IncidentItem = {
  id: string;
  category: string;
  location: string;
  description: string;
  date_reported: string;
  status: string;
  is_anonymous?: boolean;
  media_url?: string | null;
};

export function SystemAdminHome() {
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);

  const loadIncidents = () => {
    staffRequest('/incidents/anonymous')
      .then((res) => setIncidents(Array.isArray(res?.incidents) ? res.incidents : []))
      .catch(() => {});
  };

  useEffect(() => {
    loadIncidents();
    const timer = setInterval(loadIncidents, 5000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="admin-home space-y-6">
      <section className="safety-panel space-y-3" aria-label="Student incident reports">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-bold text-espresso-900">
              <FileWarning size={20} className="text-terracotta-600" /> Student Incident Reports ({incidents.length})
            </h3>
            <p className="text-xs text-espresso-600">Reports submitted from the mobile app, including anonymous reports.</p>
          </div>
          <button type="button" onClick={loadIncidents} className="secondary-action" aria-label="Refresh incident reports">
            <RefreshCw size={15} /> Refresh
          </button>
        </div>

        {incidents.length === 0 ? (
          <p className="text-sm text-espresso-500">No incident reports submitted yet.</p>
        ) : (
          <div className="space-y-2.5">
            {incidents.map((item) => (
              <article key={item.id} className="p-4 rounded-2xl bg-white border border-sand-300 shadow-warm-sm space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-terracotta-600">{item.id}</span>
                    <strong className="text-sm text-espresso-900">{item.category}</strong>
                    {item.is_anonymous && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sand-200 text-espresso-800 uppercase">
                        Anonymous
                      </span>
                    )}
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                    {item.status}
                  </span>
                </div>
                <p className="text-xs text-espresso-700 flex items-center gap-1.5">
                  <MapPin size={13} className="text-crimson-500 shrink-0" /> {item.location} · {item.date_reported}
                </p>
                <p className="text-sm text-espresso-800">{item.description}</p>
                {item.media_url && (
                  <img
                    src={item.media_url}
                    alt="Attached incident evidence"
                    className="mt-2 max-h-64 w-auto rounded-xl border border-sand-300 object-contain"
                  />
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <OperationsAdmin />
    </div>
  );
}
