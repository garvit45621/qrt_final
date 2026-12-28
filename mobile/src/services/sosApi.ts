import { SosAlert, SosLocation, SosStatus } from '../types/sos';

const LOCAL_BASE_URL = 'http://10.110.38.200:5005/api';
const PROD_BASE_URL = 'https://suraksha-backend-bobz.onrender.com/api';
const activeAlerts = new Map<string, SosAlert>();

function mapBackendStatus(raw?: string): SosStatus {
  switch (raw?.toUpperCase()) {
    case 'RESOLVED':
    case 'CANCELLED':
      return 'Resolved';
    case 'ACKNOWLEDGED':
    case 'ACCEPTED':
    case 'RESPONDER_ON_THE_WAY':
    case 'EN_ROUTE':
    case 'DISPATCHED':
    case 'QRT_DISPATCHED':
      return 'Responder on the way';
    case 'ACTIVE_DISPATCH':
    default:
      return 'Delivered';
  }
}

export const sosApi = {
  async sendSos(params: {
    studentId: string;
    studentName: string;
    location: SosLocation | null;
    voiceTriage?: { transcript: string; decibelSpike?: number; audioBase64?: string } | null;
  }): Promise<SosAlert> {
    const payload = JSON.stringify({
      user_id: params.studentId,
      user_name: params.studentName,
      latitude: params.location?.latitude ?? 13.1332,
      longitude: params.location?.longitude ?? 77.5670,
      location_name: 'BMSIT Campus',
      ...(params.voiceTriage
        ? {
            voice_transcript: params.voiceTriage.transcript,
            decibel_spike: params.voiceTriage.decibelSpike ?? 85,
            ...(params.voiceTriage.audioBase64 ? { audio_base64: params.voiceTriage.audioBase64 } : {}),
          }
        : {}),
    });

    let response: Response;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      response = await fetch(`${LOCAL_BASE_URL}/sos/trigger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
    } catch {
      response = await fetch(`${PROD_BASE_URL}/sos/trigger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });
    }

    if (!response.ok) {
      throw new Error(`Security server returned ${response.status}`);
    }

    const data = await response.json();
    const raw = data?.sosAlert;
    const now = new Date().toISOString();

    const alert: SosAlert = {
      id: raw?.id ?? `sos_${Date.now()}`,
      studentId: raw?.user_id ?? params.studentId,
      studentName: raw?.user_name ?? params.studentName,
      status: mapBackendStatus(raw?.status),
      location:
        typeof raw?.latitude === 'number' && typeof raw?.longitude === 'number'
          ? {
              latitude: raw.latitude,
              longitude: raw.longitude,
              accuracy: params.location?.accuracy ?? null,
              updatedAt: raw?.created_at ?? now,
            }
          : params.location,
      agnesTriage:
        raw?.acoustic_triage ??
        (data?.acousticTriage
          ? `${data?.screamPrediction?.threat_level || data.acousticTriage.threat_level} — ${data.acousticTriage.tactical_directive || data.acousticTriage.recommended_response || ''}`
          : null),
      createdAt: raw?.created_at ?? now,
      updatedAt: now,
    };

    activeAlerts.set(alert.id, alert);
    return alert;
  },

  async updateSosLocation(sosId: string, location: SosLocation): Promise<void> {
    const existing = activeAlerts.get(sosId);
    if (existing && existing.status !== 'Resolved') {
      existing.location = location;
      existing.updatedAt = new Date().toISOString();
    }
  },

  async getSosStatus(sosId: string): Promise<SosAlert | null> {
    const existing = activeAlerts.get(sosId);
    if (!existing) return null;

    // Poll public status endpoint if friend's backend exposes GET /sos/:id/status;
    // otherwise stay at 'Delivered' until dispatched/resolved on the website.
    for (const base of [LOCAL_BASE_URL, PROD_BASE_URL]) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2500);
        const res = await fetch(`${base}/sos/${sosId}/status`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          const data = await res.json();
          const mapped = mapBackendStatus(data?.status ?? data?.sosAlert?.status);
          if (mapped !== existing.status) {
            existing.status = mapped;
            existing.updatedAt = new Date().toISOString();
          }
          break;
        }
      } catch {
        // Ignore if endpoint not yet exposed or unreachable
      }
    }

    return { ...existing };
  },

  async resolveSos(sosId: string): Promise<SosAlert | null> {
    const existing = activeAlerts.get(sosId);
    if (!existing) return null;
    existing.status = 'Resolved';
    existing.updatedAt = new Date().toISOString();
    return { ...existing };
  },

  async cancelSos(sosId: string): Promise<SosAlert | null> {
    for (const base of [LOCAL_BASE_URL, PROD_BASE_URL]) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);
        const res = await fetch(`${base}/sos/${sosId}/cancel`, {
          method: 'POST',
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (res.ok) break;
      } catch {
        // Ignore if unreachable or staff-gated
      }
    }
    const existing = activeAlerts.get(sosId);
    if (!existing) return null;
    existing.status = 'Resolved';
    existing.updatedAt = new Date().toISOString();
    return { ...existing };
  },
};
