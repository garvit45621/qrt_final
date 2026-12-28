export interface SafetyHazard {
  id: string;
  title: string;
  description: string;
  severity: 'high' | 'medium' | 'safe';
  latitude: number;
  longitude: number;
  verifiedBySecurity: boolean;
  updatedAt: string;
}

const VERIFIED_HAZARDS: SafetyHazard[] = [
  {
    id: 'haz_1',
    title: 'BMSIT Main Gate Security Post',
    description: '24/7 staffed security helpdesk & emergency call point.',
    severity: 'safe',
    latitude: 13.1331,
    longitude: 77.5685,
    verifiedBySecurity: true,
    updatedAt: '24/7 Active Post',
  },
  {
    id: 'haz_2',
    title: 'BMSIT Hostel Pathway — Dim Lighting',
    description: 'Streetlight repair scheduled. Use main walkway after 8 PM.',
    severity: 'medium',
    latitude: 13.1336,
    longitude: 77.5679,
    verifiedBySecurity: true,
    updatedAt: 'Verified by Campus Security',
  },
  {
    id: 'haz_3',
    title: 'Academic Block Rear Construction',
    description: 'Pathway closed after 7 PM. Security patrol stationed nearby.',
    severity: 'high',
    latitude: 13.1326,
    longitude: 77.5691,
    verifiedBySecurity: true,
    updatedAt: 'Verified by Campus Security',
  },
];

export const mapApi = {
  async getVerifiedHazards(): Promise<SafetyHazard[]> {
    await new Promise((resolve) => setTimeout(resolve, 250));
    return VERIFIED_HAZARDS;
  },
};
