import { IncidentReport, SubmitReportPayload } from '../types/report';

const reportsStore: IncidentReport[] = [
  {
    id: 'rep_demo_1',
    description: 'Broken streetlight near North Hostel pathway.',
    locationText: 'North Hostel Gate 2',
    media: null,
    isAnonymous: true,
    status: 'Under Review',
    createdAt: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
  },
];

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const reportApi = {
  async listReports(): Promise<IncidentReport[]> {
    await delay(300);
    return [...reportsStore];
  },

  async submitReport(payload: SubmitReportPayload): Promise<IncidentReport> {
    await delay(450);

    const description = payload.description.trim();
    const locationText = payload.locationText.trim();

    if (!description) {
      throw new Error('Please describe the incident.');
    }
    if (!locationText) {
      throw new Error('Please provide a location.');
    }

    const report: IncidentReport = {
      id: `rep_${Date.now()}`,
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
