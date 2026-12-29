import { useEffect, useState } from 'react';
import { AlertTriangle, HeartPulse, Send, ShieldAlert, Sparkles } from 'lucide-react';
import { staffRequest } from '../../api/client';

type ChatMsg = {
  id: string;
  role: 'user' | 'assistant';
  text?: string;
  advice?: {
    summary: string;
    steps: string[];
    urgency: string;
    provider?: string;
    model?: string;
    responseMs?: number;
    disclaimer?: string;
  };
};

const QUICK_PROMPTS = [
  'Person is unconscious or fainting',
  'Heavy bleeding / deep cut',
  'Panic attack or trouble breathing',
  'Possible fracture or head/neck injury',
  'Heatstroke / dizziness / burn',
];

export function QrtMedicalChatbot() {
  const [assignments, setAssignments] = useState<any[]>([]);
  const [selectedSosId, setSelectedSosId] = useState<string>('');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      advice: {
        summary: 'Agnes Medical Assistant is ready. Tap a symptom below or describe what you see on site.',
        steps: [
          'Select your active SOS above if you want location & triage context included.',
          'Tap any quick button for instant first-aid steps.',
        ],
        urgency: 'READY · Fast First-Aid Guidance',
      },
    },
  ]);

  useEffect(() => {
    staffRequest('/assignments')
      .then((res) => {
        const list = (Array.isArray(res?.assignments) ? res.assignments : []).filter(
          (a: any) => !a.sos_resolved && a.status !== 'resolved' && a.status !== 'rejected',
        );
        setAssignments(list);
        if (list[0]?.emergency_id) setSelectedSosId(list[0].emergency_id);
      })
      .catch(() => {});
  }, []);

  const ask = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || busy) return;
    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: 'user', text: q };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setBusy(true);
    try {
      const res = await staffRequest('/agnes/medical-assistant', {
        method: 'POST',
        body: JSON.stringify({ question: q, sosId: selectedSosId || undefined }),
      });
      if (res?.advice) {
        setMessages((prev) => [
          ...prev,
          { id: `a-${Date.now()}`, role: 'assistant', advice: res.advice },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Unable to reach Medical Assistant.',
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="qrt-workspace space-y-4" aria-label="QRT Medical Assistant Chatbot">
      <div className="bg-white p-4 rounded-2xl border border-sand-300 shadow-warm-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-espresso-900">
            <HeartPulse size={20} className="text-crimson-600" /> Agnes Medical Assistant
          </h2>
          <p className="text-xs text-espresso-600">
            Fast on-site first-aid guidance for QRT responders (Agnes AI + instant medical fallback).
          </p>
        </div>

        {assignments.length > 0 && (
          <select
            aria-label="Active SOS context"
            value={selectedSosId}
            onChange={(e) => setSelectedSosId(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-sand-300 bg-sand-50 text-xs font-bold text-espresso-900"
          >
            {assignments.map((a) => (
              <option key={a.id} value={a.emergency_id}>
                {a.emergency_id} · {a.emergency?.location_name || 'Campus'}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Quick 1-Tap Symptom Buttons */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={busy}
            onClick={() => void ask(prompt)}
            className="px-3 py-1.5 rounded-full bg-white border border-sand-300 hover:border-crimson-400 hover:bg-crimson-50 text-xs font-semibold text-espresso-900 transition-colors"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Chat Messages */}
      <div className="bg-white rounded-2xl border border-sand-300 p-4 space-y-3 max-h-[420px] overflow-y-auto">
        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div className="px-4 py-2.5 rounded-2xl bg-espresso-900 text-white text-xs font-medium max-w-[80%]">
                {m.text}
              </div>
            </div>
          ) : m.advice ? (
            <div key={m.id} className="p-4 rounded-2xl bg-sand-50 border border-sand-200 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-crimson-100 text-crimson-800 font-bold text-[10px]">
                  <ShieldAlert size={11} /> {m.advice.urgency}
                </span>
                {m.advice.provider && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-espresso-500">
                    <Sparkles size={11} /> {m.advice.provider} ({m.advice.model}) · {m.advice.responseMs}ms
                  </span>
                )}
              </div>
              <strong className="block text-sm text-espresso-900">{m.advice.summary}</strong>
              <ol className="list-decimal list-inside space-y-1 text-espresso-800">
                {m.advice.steps.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ol>
              {m.advice.disclaimer && (
                <p className="text-[11px] text-amber-800 flex items-center gap-1 pt-1">
                  <AlertTriangle size={12} /> {m.advice.disclaimer}
                </p>
              )}
            </div>
          ) : (
            <div key={m.id} className="p-3 rounded-xl bg-crimson-50 text-crimson-800 text-xs font-semibold">
              {m.text}
            </div>
          ),
        )}
        {busy && <p className="text-xs text-espresso-500 font-medium">Getting medical steps…</p>}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Describe injury or symptoms (e.g., sprained ankle, dizzy, bleeding)…"
          className="flex-1 px-4 py-2.5 rounded-xl border border-sand-300 bg-white text-xs text-espresso-900"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="px-4 py-2.5 rounded-xl bg-crimson-600 hover:bg-crimson-700 text-white font-bold text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Send size={13} /> Ask
        </button>
      </form>
    </section>
  );
}
