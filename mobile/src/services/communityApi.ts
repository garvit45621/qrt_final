const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://suraksha-backend-bobz.onrender.com/api';

export interface CommunityWatchItem {
  id: string;
  title: string;
  category: string;
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  upvotes_count: number;
  upvoted_by_users: string[];
  severity: string;
  status: string;
  reported_by_role?: string;
  verification_update?: string;
  created_at?: string;
}

export const communityApi = {
  async getFeed(): Promise<CommunityWatchItem[]> {
    const res = await fetch(`${API_BASE_URL}/community/feed`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || 'Unable to load Community Watch feed.');
    return Array.isArray(data?.items) ? data.items : [];
  },

  async endorse(id: string, userId: string) {
    const res = await fetch(`${API_BASE_URL}/community/upvote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, user_id: userId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || 'Unable to endorse case.');
    return data;
  },

  async reportHazard(payload: {
    title: string;
    location: string;
    category?: string;
    severity?: string;
    latitude?: number | null;
    longitude?: number | null;
  }) {
    const res = await fetch(`${API_BASE_URL}/community/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        reported_by_role: 'student',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || 'Unable to post Community Watch report.');
    return data;
  },
};
