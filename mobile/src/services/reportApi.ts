import { IncidentReport, SubmitReportPayload } from '../types/report';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://suraksha-backend-bobz.onrender.com/api';

const reportsStore: IncidentReport[] = [];

export const reportApi = {
  async listReports(): Promise<IncidentReport[]> {
    return [...reportsStore];
  },

  async submitReport(payload: SubmitReportPayload): Promise<IncidentReport> {
    const description = payload.description.trim();
    const locationText = payload.locationText.trim();

    if (!description) {
      throw new Error('Please describe the incident.');
    }
    if (!locationText) {
      throw new Error('Please provide a location.');
    }

    const formattedLocation =
      payload.latitude != null && payload.longitude != null
        ? `${locationText} (${payload.latitude.toFixed(4)}, ${payload.longitude.toFixed(4)})`
        : locationText;

    const response = await fetch(`${API_BASE_URL}/incidents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'Student Incident Report',
        location: formattedLocation,
        description,
        anonymous: payload.isAnonymous,
        media_url: payload.media?.base64DataUrl || null,
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error || 'Unable to submit incident report.');
    }

    const report: IncidentReport = {
      id: data?.incident?.id || `rep_${Date.now()}`,
      description,
      locationText,
      latitude: payload.latitude,
      longitude: payload.longitude,
      media: payload.media,
      isAnonymous: payload.isAnonymous,
      ...(payload.isAnonymous
        ? {}
        : {
            studentId: payload.studentId,
            studentName: payload.studentName,
          }),
      status: 'Submitted',
      createdAt: new Date().toISOString(),
    };

    reportsStore.unshift(report);
    return report;
  },
};
