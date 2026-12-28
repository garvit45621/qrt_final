import { useEffect, useRef, useState } from 'react';
import { LiveSOSTracking } from './LiveSOSTracking';
import { SafetyTools } from './SafetyTools';
import { staffRequest } from '../../api/client';

export function SOSLocationSharing({
  userId,
  openRequest = 0,
  inline = false,
}: {
  inline?: boolean;
  userId: string;
  openRequest?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const [permission, setPermission] = useState('unknown');
  const [session, setSession] = useState('');
  const [sharing, setSharing] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const watch = useRef<number | null>(null);
  const heartbeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionRef = useRef('');
  const lastSent = useRef(0);
  useEffect(() => {
    if (openRequest) setExpanded(true);
  }, [openRequest]);
  const [seconds, count] = useState<number | null>(null);
  const [events, log] = useState<any[]>([]);
  const mounted = useRef(true);
  const trigger = () => {
    if (!busy && !sessionRef.current) count((n) => n ?? 5);
  };
  useEffect(() => {
    if (seconds === null) return;
    if (seconds === 0) {
      count(null);
      start();
      return;
    }
    const timer = setTimeout(() => count(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  const toggle = () => setExpanded((value) => !value);
  const requestPermission = () => {
    if (!navigator.geolocation) {
      setMessage('Location is unavailable on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => {
        setPermission('granted');
        setMessage('Location permission granted. Sharing starts only when you start an SOS.');
      },
      (error) => {
        setPermission(error.code === 1 ? 'denied' : 'unknown');
        setMessage('Location permission is needed for live SOS tracking. Check your browser settings.');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  };
  useEffect(() => {
    let permissionStatus: PermissionStatus | undefined;
    if (navigator.permissions)
      void navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          permissionStatus = status;
          setPermission(status.state);
          status.onchange = () => setPermission(status.state);
        })
        .catch(() => {});
    return () => {
      if (permissionStatus) permissionStatus.onchange = null;
    };
  }, []);
  useEffect(() => {
    let active = true;
    mounted.current = true;
    async function poll() {
      const before = sessionRef.current;
      try {
        const data = await staffRequest('/tracking/mine');
        if (!active || sessionRef.current !== before) return;
        log(data.events || []);
        if (before && !data.sosId) {
          stopDevice();
          sessionRef.current = '';
          setSession('');
          setMessage('SOS ended. Location sharing stopped.');
        } else if (data.sosId && !before) {
          sessionRef.current = data.sosId;
          setSession(data.sosId);
          count(null);
          setMessage('An SOS is active. Resume sharing or cancel it.');
        }
      } catch {
        if (active) setMessage('Cannot reach security. Check your connection.');
      }
    }
    void poll();
    const timer = setInterval(poll, 4000);
    return () => {
      active = false;
      mounted.current = false;
      clearInterval(timer);
    };
  }, []);
  const stopDevice = () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    if (heartbeat.current) clearInterval(heartbeat.current);
    heartbeat.current = null;
    setSharing(false);
  };
  const stop = async () => {
    stopDevice();
    const id = sessionRef.current;
    if (!id) return;
    try {
      await staffRequest(`/tracking/${encodeURIComponent(id)}/stop`, { method: 'POST' });
      sessionRef.current = '';
      setSession('');
      setMessage('SOS sharing stopped.');
    } catch {
      setMessage(
        'Updates stopped on this device. Could not confirm cancellation. Retry stopping when connected.',
      );
    }
  };
  useEffect(
    () => () => {
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
      if (heartbeat.current) clearInterval(heartbeat.current);
    },
    [],
  );
  const start = () => {
    if (!navigator.geolocation) {
      setMessage('Location is unavailable on this device.');
      return;
    }
    const resuming = sessionRef.current;
    setBusy(true);
    setMessage('Requesting GPS permission…');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        if (!mounted.current || resuming !== sessionRef.current) {
          setBusy(false);
          return;
        }
        setPermission('granted');
        const coords = (p: GeolocationPosition) => ({
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy,
        });
        try {
          const result = resuming
            ? await staffRequest('/tracking/' + encodeURIComponent(resuming) + '/location', {
                method: 'POST',
                body: JSON.stringify(coords(position)),
              }).then(() => ({ sosId: resuming }))
            : await staffRequest('/tracking/start', {
                method: 'POST',
                body: JSON.stringify({ consent: true, ...coords(position) }),
              });
          if (!mounted.current || (resuming && resuming !== sessionRef.current)) return;
          sessionRef.current = result.sosId;
          setSession(result.sosId);
          setMessage('SOS active. Your assigned responder can see location updates.');
          setSharing(true);
          lastSent.current = Date.now();
          const send = async (next: GeolocationPosition) => {
            if (
              !mounted.current ||
              watch.current === null ||
              Date.now() - lastSent.current < 5000 ||
              sessionRef.current !== result.sosId
            )
              return;
            lastSent.current = Date.now();
            try {
              await staffRequest(`/tracking/${encodeURIComponent(result.sosId)}/location`, {
                method: 'POST',
                body: JSON.stringify(coords(next)),
              });
              setMessage('SOS active. Location updated.');
            } catch {
              setMessage('Location update failed or SOS closed. Check connection and sharing status.');
            }
          };
          const onError = (error: GeolocationPositionError) => {
            if (error.code === 1) {
              setPermission('denied');
              stopDevice();
              setMessage('GPS permission revoked. SOS remains active.');
            } else setMessage('GPS unavailable. The responder sees the last known location.');
          };
          const options = { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 };
          watch.current = navigator.geolocation.watchPosition(send, onError, options);
          heartbeat.current = setInterval(
            () => navigator.geolocation.getCurrentPosition(send, onError, options),
            10000,
          );
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Unable to start SOS sharing.');
        } finally {
          setBusy(false);
        }
      },
      (error) => {
        setBusy(false);
        setPermission(error.code === 1 ? 'denied' : 'unknown');
        setMessage(
          error.code === 1
            ? 'Location permission denied. No new SOS sent. Contact security directly or enable GPS.'
            : 'GPS unavailable. No new SOS sent. Contact security directly or try again.',
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  };
  return (
    <div className="relative">
      {!inline && (
        <button
          className="ops-action"
          disabled={seconds !== null || busy}
          aria-expanded={expanded}
          onClick={toggle}
        >
          SOS sharing
        </button>
      )}
      {(inline || expanded) && (
        <section
          className={
            inline
              ? 'safety-panel'
              : 'absolute right-0 top-full mt-2 z-50 bg-white border rounded-xl shadow-lg p-4 w-80 space-y-3'
          }
          aria-label="SOS location sharing"
        >
          <h2 className="font-bold">Location sharing</h2>
          <p className="text-sm">
            Starting SOS shares your name, ID and GPS with campus security and your assigned responder. Keep
            this page open for updates.
          </p>
          <p className="text-sm">Browser permission · {permission}</p>
          {permission !== 'granted' && (
            <button className="underline text-sm font-bold" onClick={requestPermission}>
              Request location permission
            </button>
          )}
          {permission === 'denied' && (
            <p role="alert">
              Live tracking requires location permission. Change this site's location permission in your
              browser settings.
            </p>
          )}
          {message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}
          {session && <p className="text-xs break-all">{session}</p>}
          {session ? (
            <>
              {!sharing && (
                <button className="primary-action" disabled={busy} onClick={start}>
                  Resume location sharing
                </button>
              )}
              <button className="primary-action" onClick={() => void stop()}>
                Stop sharing and cancel SOS
              </button>
            </>
          ) : seconds !== null ? (
            <button className="safety-sos" onClick={() => count(null)} aria-live="assertive">
              Cancel · {seconds}s
            </button>
          ) : (
            <button className="safety-sos" disabled={busy} onClick={trigger}>
              {busy ? 'Locating…' : 'SOS'}
              <small>Share GPS after 5 seconds</small>
            </button>
          )}
          {session && sharing && (
            <button className="underline" onClick={stopDevice}>
              Pause GPS only
            </button>
          )}
          {session && <LiveSOSTracking ids={[session]} self />}
          {!!events.length && (
            <ol className="safety-history">
              {events.map((e, i) => (
                <li key={i}>
                  {e.action.replaceAll('_', ' ')} · {new Date(e.at + 'Z').toLocaleString()}
                </li>
              ))}
            </ol>
          )}
          {inline && <SafetyTools trigger={trigger} />}
        </section>
      )}
    </div>
  );
}
