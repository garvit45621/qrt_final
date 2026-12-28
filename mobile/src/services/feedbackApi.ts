const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://suraksha-backend-bobz.onrender.com/api';

export type FeedbackCategory = 'sos_response' | 'voice_sos' | 'bug' | 'feature' | 'general';

export interface SubmitFeedbackPayload {
  sos_id?: string | null;
  user_id?: string;
  category: FeedbackCategory;
  rating: number;
  tags?: string[];
  comment?: string;
  anonymous?: boolean;
}

export const feedbackApi = {
  async submitFeedback(payload: SubmitFeedbackPayload) {
    const res = await fetch(`${API_BASE_URL}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'Could not submit feedback.');
    }
    return data.feedback;
  },
};
