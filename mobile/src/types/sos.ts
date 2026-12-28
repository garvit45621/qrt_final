export type SosStatus =
  | 'Sending'
  | 'Delivered'
  | 'Acknowledged'
  | 'Responder on the way'
  | 'Resolved';

export interface SosLocation {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  updatedAt: string;
}

export interface SosAlert {
  id: string;
  studentId: string;
  studentName: string;
  status: SosStatus;
  location: SosLocation | null;
  agnesTriage?: string | null;
  createdAt: string;
  updatedAt: string;
}
