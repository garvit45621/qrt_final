import * as SecureStore from 'expo-secure-store';
import { StudentUser } from '../types/auth';

const TOKEN_KEY = 'suraksha_auth_token';
const USER_KEY = 'suraksha_auth_user';

export const sessionStorage = {
  async saveSession(token: string, user: StudentUser): Promise<void> {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
  },

  async getSession(): Promise<{ token: string; user: StudentUser } | null> {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    const userJson = await SecureStore.getItemAsync(USER_KEY);
    if (!token || !userJson) {
      return null;
    }
    try {
      const user = JSON.parse(userJson) as StudentUser;
      return { token, user };
    } catch {
      return null;
    }
  },

  async clearSession(): Promise<void> {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(USER_KEY);
  },
};
