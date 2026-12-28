import type { GPSLocation } from "./LiveSOSMap";
export type Fix = {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
};
export type RescueRoute = {
  id: string;
  coordinates: [number, number][];
  distanceMeters: number;
  durationSeconds: number;
  hazardIds: string[];
  mappedHazardScore: number;
  destinationOffsetMeters: number;
  instructions: { text: string; distanceMeters: number | null }[];
};
export type RescuePlan = {
  id: string;
  sosId: string;
  generatedAt: string;
  reviewStatus: string;
  guidance: string;
  severity: string;
  location: GPSLocation | null;
  origin: Fix | null;
  tracking: { status: string; ageSeconds: number | null };
  routes: RescueRoute[];
  routeStatus: string;
  routeMode: string;
  routeProvider: string;
  scoreExplanation: string;
  warnings: string[];
  hazards: (Fix & { id: string; title: string; severity: string })[];
  safeZones: (Fix & {
    id: string;
    name: string;
    kind: string;
    distanceMeters: number;
  })[];
  availableResponders: { id: string; name: string }[];
  ai: { status: string; guidance: string | null; reason: string | null };
};
export type Assignment = {
  id: string;
  emergency_id: string;
  status: string;
  sos_status?: string;
  sos_resolved?: boolean;
  acoustic_triage?: string;
  created_at: string;
  emergency: {
    user_name?: string;
    user_id?: string;
    location_name?: string;
    category?: string;
  } & Partial<GPSLocation>;
  history: { status: string; at: string }[];
  responseEvents?: { action: string; note: string; at: string }[];
};
export const closedAssignment = (a: Assignment) =>
  ["resolved", "rejected"].includes(a.status) ||
  ["RESOLVED", "CANCELLED"].includes(a.sos_status || "");
export const responseLabels: Record<string, string> = {
  assigned: "Assigned",
  accepted: "Accepted",
  rejected: "Rejected",
  en_route: "En route",
  arrived: "Arrived",
  resolved: "Resolved",
};
export const parseTime = (value?: string) =>
  value
    ? Date.parse(value.includes("T") ? value : value.replace(" ", "T") + "Z")
    : NaN;
