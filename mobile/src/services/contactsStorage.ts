import * as SecureStore from 'expo-secure-store';
import { sessionStorage } from './sessionStorage';

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  relation: string;
}

const CONTACTS_KEY = 'suraksha_emergency_contacts';
const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://suraksha-backend-bobz.onrender.com/api';

async function resolveUserId(): Promise<string> {
  const session = await sessionStorage.getSession();
  return session?.user?.id || 'STU2026001';
}

export const contactsStorage = {
  async getContacts(): Promise<EmergencyContact[]> {
    try {
      const userId = await resolveUserId();
      const res = await fetch(`${API_BASE_URL}/contacts/${encodeURIComponent(userId)}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.contacts)) {
          await SecureStore.setItemAsync(CONTACTS_KEY, JSON.stringify(data.contacts));
          return data.contacts;
        }
      }
    } catch {
      // Fallback to local cache when offline
    }
    try {
      const raw = await SecureStore.getItemAsync(CONTACTS_KEY);
      if (!raw) return [];
      return JSON.parse(raw) as EmergencyContact[];
    } catch {
      return [];
    }
  },

  async saveContacts(contacts: EmergencyContact[]): Promise<void> {
    await SecureStore.setItemAsync(CONTACTS_KEY, JSON.stringify(contacts));
  },

  async addContact(
    contact: Omit<EmergencyContact, 'id'>
  ): Promise<EmergencyContact[]> {
    const id = `cnt_${Date.now()}`;
    try {
      const userId = await resolveUserId();
      const res = await fetch(`${API_BASE_URL}/contacts/${encodeURIComponent(userId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...contact }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.contacts)) {
          await this.saveContacts(data.contacts);
          return data.contacts;
        }
      }
    } catch {
      // Fallback to local cache when offline
    }
    const existing = await this.getContacts();
    const next: EmergencyContact[] = [...existing, { ...contact, id }];
    await this.saveContacts(next);
    return next;
  },

  async removeContact(id: string): Promise<EmergencyContact[]> {
    try {
      const userId = await resolveUserId();
      const res = await fetch(`${API_BASE_URL}/contacts/${encodeURIComponent(userId)}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.contacts)) {
          await this.saveContacts(data.contacts);
          return data.contacts;
        }
      }
    } catch {
      // Fallback to local cache when offline
    }
    const existing = await this.getContacts();
    const next = existing.filter((c) => c.id !== id);
    await this.saveContacts(next);
    return next;
  },
};
