import { useEffect, useRef, useState } from 'react';
import { ShakeDetector } from '../../utils/shakeDetector';
import { staffRequest } from '../../api/client';
import './safety.css';

export function SafetyTools({ trigger }: { trigger: () => void }) {
  const fire = useRef(trigger);
  fire.current = trigger;
  const [mode, setMode] = useState('');
  const [contact, setContact] = useState('');
  const [reports, setReports] = useState<any[]>([]);
  const [notice, say] = useState('');
  const [loaded, ready] = useState(false);
  const refresh = () =>
    Promise.all([staffRequest('/tracking/preferences'), staffRequest('/incidents/mine')])
      .then(([p, r]) => {
        setContact(p.contact);
        setReports(r.reports);
        ready(true);
      })
      .catch(() => say('Unable to load safety records.'));
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    let closed = false,
      dispose = () => {};
    const stop = () => {
      setMode('');
      say('Sensor stopped. Tap SOS to send an alert.');
    };
    async function listen() {
      if (mode === 'Shake') {
        const motion = (window as any).DeviceMotionEvent;
        if (!motion || (motion.requestPermission && (await motion.requestPermission()) !== 'granted'))
          throw Error();
        if (closed) return;
        const detector = new ShakeDetector();
        const read = (e: DeviceMotionEvent) => {
          if (
            detector.processSample({
              acceleration: e.acceleration,
              accelerationIncludingGravity: e.accelerationIncludingGravity,
              rotationRate: e.rotationRate,
              timestamp: Date.now(),
            }).triggered
          )
            fire.current();
        };
        window.addEventListener('devicemotion', read);
        dispose = () => window.removeEventListener('devicemotion', read);
      } else if (mode === 'Voice') {
        const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        const speech = new Speech();
        speech.continuous = true;
        speech.lang = 'en-IN';
        speech.onresult = (e: any) => {
          if (!closed && /help suraksha/i.test(e.results[e.resultIndex][0].transcript)) fire.current();
        };
        speech.onend = () => {
          if (!closed) stop();
        };
        speech.start();
        dispose = () => speech.abort();
      } else if (mode === 'Loud sound') {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const release = () => stream.getTracks().forEach((t) => t.stop());
        if (closed) {
          release();
          return;
        }
        dispose = release;
        const context = new AudioContext(),
          analyser = context.createAnalyser();
        context.createMediaStreamSource(stream).connect(analyser);
        const samples = new Float32Array(analyser.fftSize);
        let hits = 0;
        const timer = setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          hits = Math.sqrt(samples.reduce((n, x) => n + x * x, 0) / samples.length) > 0.35 ? hits + 1 : 0;
          if (hits === 3) fire.current();
        }, 100);
        dispose = () => {
          clearInterval(timer);
          release();
          void context.close();
        };
      }
    }
    void listen().catch(() => {
      if (!closed) {
        setMode('');
        say('Sensor unavailable or permission denied. Use the SOS button.');
      }
    });
    return () => {
      closed = true;
      dispose();
    };
  }, [mode]);
  return (
    <>
      <details>
        <summary>Hands-free SOS · {mode || 'Off'}</summary>
        <p>
          While this page is open, shake your phone, say “Help Suraksha” or use sustained loud sound. Voice
          may use browser speech services. Sound detection is uncalibrated and can trigger false alarms.
        </p>
        <div className="safety-row">
          {['Shake', 'Voice', 'Loud sound'].map((item) => (
            <button
              key={item}
              aria-pressed={mode === item}
              onClick={() => {
                say('');
                setMode(mode === item ? '' : item);
              }}
            >
              {item}
            </button>
          ))}
        </div>
      </details>
      <details>
        <summary>Emergency contact & privacy</summary>
        <p>
          Only shared with security and your assigned responder during SOS. Clear the field and save to remove
          it.
        </p>
        <label>
          Contact name and phone
          <input
            disabled={!loaded}
            maxLength={150}
            value={contact}
            onChange={(e) => setContact(e.target.value)}
          />
        </label>
        <button
          disabled={!loaded}
          onClick={() =>
            staffRequest('/tracking/preferences', { method: 'PUT', body: JSON.stringify({ contact }) })
              .then(() => say('Contact saved.'))
              .catch(() => say('Contact could not be saved.'))
          }
        >
          Save contact
        </button>
      </details>
      <details
        onToggle={(e) => {
          if (e.currentTarget.open) void refresh();
        }}
      >
        <summary>My incident history</summary>
        {loaded && !reports.length && <p>No linked reports. Anonymous reports are excluded.</p>}
        {reports.map((r) => (
          <article key={r.id}>
            <strong>
              {r.category} · {r.status}
            </strong>
            <p>
              {r.id} · {r.created_at} UTC
            </p>
            {r.events.map((e: any, i: number) => (
              <p key={i}>
                {e.action} · {e.at} UTC
              </p>
            ))}
          </article>
        ))}
      </details>
      {notice && <p role="status">{notice}</p>}
    </>
  );
}
