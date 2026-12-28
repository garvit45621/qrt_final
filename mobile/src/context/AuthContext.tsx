import React, { createContext, useContext, useEffect, useState } from 'react';
import { authApi } from '../services/mockApi';
import { sessionStorage } from '../services/sessionStorage';
import { LoginPayload, RegisterPayload, StudentUser } from '../types/auth';

interface AuthContextValue {
  user: StudentUser | null;
  token: string | null;
  isLoading: boolean;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<StudentUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    sessionStorage
      .getSession()
      .then((session) => {
        if (mounted && session) {
          setToken(session.token);
          setUser(session.user);
        }
      })
      .finally(() => {
        if (mounted) {
          setIsLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  const login = async (payload: LoginPayload) => {
    const response = await authApi.login(payload);
    await sessionStorage.saveSession(response.token, response.user);
    setToken(response.token);
    setUser(response.user);
  };

  const register = async (payload: RegisterPayload) => {
    const response = await authApi.register(payload);
    await sessionStorage.saveSession(response.token, response.user);
    setToken(response.token);
    setUser(response.user);
  };

  const logout = async () => {
    await sessionStorage.clearSession();
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
