export type ReportStatus = 'Submitted' | 'Under Review' | 'Resolved';

export interface ReportMedia {
  uri: string;
  type: 'image' | 'video';
  metadataStripped: boolean;
  base64DataUrl?: string;
}

export interface IncidentReport {
  id: string;
  description: string;
  locationText: string;
  latitude?: number;
  longitude?: number;
  media: ReportMedia | null;
  isAnonymous: boolean;
  // Omitted when isAnonymous is true so staff never see or log sender identity
  studentId?: string;
  studentName?: string;
  status: ReportStatus;
  createdAt: string;
}

export interface SubmitReportPayload {
  description: string;
  locationText: string;
  latitude?: number;
  longitude?: number;
  media: ReportMedia | null;
  isAnonymous: boolean;
  studentId?: string;
  studentName?: string;
}
