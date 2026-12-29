import * as SecureStore from 'expo-secure-store';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://suraksha-backend-bobz.onrender.com/api';
const QRT_SESSION_KEY = 'suraksha_qrt_session_v1';

export interface QrtUser {
  id: string;
  name: string;
  role: string;
  isDemo?: boolean;
}

export interface QrtSession {
  token: string;
  user: QrtUser;
}

async function request(path: string, token?: string, init?: RequestInit) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const qrtApi = {
  async saveSession(session: QrtSession) {
    await SecureStore.setItemAsync(QRT_SESSION_KEY, JSON.stringify(session));
  },

  async getSession(): Promise<QrtSession | null> {
    try {
      const raw = await SecureStore.getItemAsync(QRT_SESSION_KEY);
      return raw ? (JSON.parse(raw) as QrtSession) : null;
    } catch {
      return null;
    }
  },

  async clearSession(token?: string) {
    if (token) {
      void fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    await SecureStore.deleteItemAsync(QRT_SESSION_KEY);
  },

  async login(id: string, passkey: string): Promise<QrtSession> {
    const data = await request('/auth/login', undefined, {
      method: 'POST',
      body: JSON.stringify({ id: id.trim(), passkey, portal: 'personnel' }),
    });
    if (!data?.token || data?.user?.role !== 'qrt') {
      throw new Error('This account is not a QRT Responder account.');
    }
    const session = { token: data.token, user: data.user };
    await qrtApi.saveSession(session);
    return session;
  },

  async getAssignments(token: string) {
    const data = await request('/assignments', token);
    return Array.isArray(data?.assignments) ? data.assignments : [];
  },

  async updateStatus(token: string, assignmentId: string, status: string) {
    return request(`/assignments/${encodeURIComponent(assignmentId)}/status`, token, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  async resolveSos(token: string, sosId: string) {
    return request(`/sos/${encodeURIComponent(sosId)}/resolve`, token, {
      method: 'POST',
    });
  },

  async getAgnesRescuePlan(token: string, sosId: string) {
    const data = await request('/agnes/rescue-plan', token, {
      method: 'POST',
      body: JSON.stringify({ sosId }),
    });
    return data?.plan || null;
  },

  async saveNote(token: string, sosId: string, note: string) {
    return request(`/sos/${encodeURIComponent(sosId)}/events`, token, {
      method: 'POST',
      body: JSON.stringify({ action: 'note', note }),
    });
  },

  async updatePosition(token: string, latitude: number, longitude: number, consent: boolean) {
    return request('/assignments/position', token, {
      method: 'PUT',
      body: JSON.stringify({ latitude, longitude, consent }),
    });
  },

  async askMedicalAssistant(token: string, question: string, sosId?: string | null) {
    const data = await request('/agnes/medical-assistant', token, {
      method: 'POST',
      body: JSON.stringify({ question, sosId: sosId || undefined }),
    });
    return data?.advice || null;
  },
};
