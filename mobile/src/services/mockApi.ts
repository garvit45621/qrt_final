import { AuthResponse, LoginPayload, RegisterPayload, StudentUser } from '../types/auth';
import { SosAlert, SosLocation, SosStatus } from '../types/sos';

const MOCK_DELAY_MS = 450;

const registeredStudents = new Map<string, StudentUser>([
  [
    'STU2026001',
    {
      id: 'usr_1',
      name: 'Ananya Sharma',
      studentId: 'STU2026001',
      phone: '9876543210',
    },
  ],
]);

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const authApi = {
  async login(payload: LoginPayload): Promise<AuthResponse> {
    await delay(MOCK_DELAY_MS);
    const studentId = payload.studentId.trim().toUpperCase();
    const phone = payload.phone.trim();

    if (!studentId || !phone) {
      throw new Error('Please enter both Student ID and phone number.');
    }

    const existing = registeredStudents.get(studentId);
    if (!existing || existing.phone !== phone) {
      throw new Error('Invalid Student ID or phone number.');
    }

    return {
      token: `mock_jwt_${studentId}_${Date.now()}`,
      user: existing,
    };
  },

  async register(payload: RegisterPayload): Promise<AuthResponse> {
    await delay(MOCK_DELAY_MS);
    const name = payload.name.trim();
    const studentId = payload.studentId.trim().toUpperCase();
    const phone = payload.phone.trim();

    if (!name || !studentId || !phone) {
      throw new Error('Please fill in your name, Student ID, and phone number.');
    }

    if (phone.length < 10) {
      throw new Error('Please enter a valid 10-digit phone number.');
    }

    const user: StudentUser = {
      id: `usr_${Date.now()}`,
      name,
      studentId,
      phone,
    };

    registeredStudents.set(studentId, user);

    return {
      token: `mock_jwt_${studentId}_${Date.now()}`,
      user,
    };
  },
};
