import { useEffect, useState } from 'react';
import { MessageSquareHeart, RefreshCw, Star } from 'lucide-react';
import { staffRequest } from '../../api/client';

type FeedbackItem = {
  id: string;
  sos_id?: string | null;
  user_id?: string | null;
  category: string;
  rating: number;
  tags: string[];
  comment: string;
  created_at: string;
};

const categoryLabels: Record<string, string> = {
  sos_response: 'SOS Response',
  voice_sos: 'Voice SOS',
  bug: 'Bug / GPS',
  feature: 'Feature Request',
  general: 'General',
};

export function AdminFeedbackSection() {
  const [feedbackList, setFeedbackList] = useState<FeedbackItem[]>([]);
  const [summary, setSummary] = useState<{ total: number; avgRating: number | null }>({ total: 0, avgRating: null });
  const [filter, setFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  const loadFeedback = () => {
    setLoading(true);
    staffRequest('/feedback')
      .then((res) => {
        setFeedbackList(Array.isArray(res?.feedback) ? res.feedback : []);
        if (res?.summary) setSummary(res.summary);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadFeedback();
    const timer = setInterval(loadFeedback, 5000);
    return () => clearInterval(timer);
  }, []);

  const visible = filter === 'all' ? feedbackList : feedbackList.filter((f) => f.category === filter);

  return (
    <section className="safety-panel space-y-4" aria-label="User feedback">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-espresso-900">
            <MessageSquareHeart size={20} className="text-terracotta-600" /> User Feedback ({summary.total})
          </h2>
          <p className="text-xs text-espresso-600">
            Post-SOS ratings and app feedback submitted by students.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {summary.avgRating != null && (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-100 text-amber-900 font-bold text-xs">
              <Star size={13} className="fill-amber-500 text-amber-500" /> {summary.avgRating} / 5 Avg
            </span>
          )}
          <button type="button" onClick={loadFeedback} className="secondary-action" aria-label="Refresh user feedback">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ['all', 'All'],
          ['sos_response', 'SOS Response'],
          ['voice_sos', 'Voice SOS'],
          ['bug', 'Bug / GPS'],
          ['feature', 'Feature Request'],
          ['general', 'General'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
              filter === key
                ? 'bg-espresso-900 text-white border-espresso-900'
                : 'bg-white text-espresso-800 border-sand-300 hover:bg-sand-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-espresso-500">No user feedback in this category yet.</p>
      ) : (
        <div className="space-y-2.5">
          {visible.map((fb) => (
            <article key={fb.id} className="p-4 rounded-2xl bg-white border border-sand-300 shadow-warm-sm space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                    {fb.rating} ★
                  </span>
                  <strong className="text-sm text-espresso-900">
                    {categoryLabels[fb.category] || fb.category}
                  </strong>
                  {fb.sos_id && (
                    <span className="font-mono text-xs font-bold text-terracotta-600">{fb.sos_id}</span>
                  )}
                  {!fb.user_id ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sand-200 text-espresso-800 uppercase">
                      Anonymous
                    </span>
                  ) : (
                    <span className="text-xs text-espresso-600">by {fb.user_id}</span>
                  )}
                </div>
                <span className="text-xs text-espresso-500">
                  {fb.created_at ? new Date(fb.created_at).toLocaleString() : ''}
                </span>
              </div>
              {Array.isArray(fb.tags) && fb.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {fb.tags.map((tag, i) => (
                    <span key={i} className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sand-100 text-espresso-800 border border-sand-300">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {fb.comment ? <p className="text-sm text-espresso-800">{fb.comment}</p> : null}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
