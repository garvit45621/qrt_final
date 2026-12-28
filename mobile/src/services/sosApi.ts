import { SosAlert, SosLocation, SosStatus } from '../types/sos';

// Point this at the same backend used by the Security Operations website.
const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://suraksha-backend-bobz.onrender.com/api';
const activeAlerts = new Map<string, SosAlert>();
const trackingTokens = new Map<string, string>();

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
      latitude: params.location?.latitude ?? null,
      longitude: params.location?.longitude ?? null,
      accuracy: params.location?.accuracy ?? null,
      location_name: params.location ? 'Shared GPS location' : 'Location unavailable',
      ...(params.voiceTriage
        ? {
            voice_transcript: params.voiceTriage.transcript,
            decibel_spike: params.voiceTriage.decibelSpike ?? 85,
            ...(params.voiceTriage.audioBase64 ? { audio_base64: params.voiceTriage.audioBase64 } : {}),
          }
        : {}),
    });

    const response = await fetch(`${API_BASE_URL}/sos/trigger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });

    if (!response.ok) {
      throw new Error(`Security server returned ${response.status}`);
    }

    const data = await response.json();
    if (!data?.trackingToken || !data?.sosAlert?.id) throw new Error('The server did not start a tracking session. Update the backend and try again.');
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
    trackingTokens.set(alert.id, data.trackingToken);
    return alert;
  },

  async updateSosLocation(sosId: string, location: SosLocation): Promise<void> {
    const existing = activeAlerts.get(sosId);
    const token = trackingTokens.get(sosId);
    if (existing && token && existing.status !== 'Resolved') {
      const response = await fetch(`${API_BASE_URL}/sos/${encodeURIComponent(sosId)}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ latitude: location.latitude, longitude: location.longitude, accuracy: location.accuracy }),
      });
      if (!response.ok) throw new Error(`Location update failed: ${response.status}`);
      existing.location = location;
      existing.updatedAt = new Date().toISOString();
    }
  },

  async getSosStatus(sosId: string): Promise<SosAlert | null> {
    const existing = activeAlerts.get(sosId);
    if (!existing) return null;

    // Poll public status endpoint if friend's backend exposes GET /sos/:id/status;
    // otherwise stay at 'Delivered' until dispatched/resolved on the website.
    for (const base of [API_BASE_URL]) {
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
    const token = trackingTokens.get(sosId);
    if (!token) throw new Error('The SOS tracking session is unavailable. Contact Security to resolve it.');
    for (const base of [API_BASE_URL]) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(`${base}/sos/${sosId}/cancel`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`Could not cancel SOS: ${res.status}`);
      } catch {
        throw new Error('Could not cancel SOS on the server. Check your connection or contact Security.');
      }
    }
    const existing = activeAlerts.get(sosId);
    if (!existing) return null;
    existing.status = 'Resolved';
    existing.updatedAt = new Date().toISOString();
    trackingTokens.delete(sosId);
    return { ...existing };
  },
};
