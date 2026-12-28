export interface StudentUser {
  id: string;
  name: string;
  studentId: string;
  phone: string;
}

export interface AuthResponse {
  token: string;
  user: StudentUser;
}

export interface RegisterPayload {
  name: string;
  studentId: string;
  phone: string;
}

export interface LoginPayload {
  studentId: string;
  phone: string;
}
