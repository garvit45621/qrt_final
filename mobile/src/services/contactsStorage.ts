import * as SecureStore from 'expo-secure-store';

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  relation: string;
}

const CONTACTS_KEY = 'suraksha_emergency_contacts';

export const contactsStorage = {
  async getContacts(): Promise<EmergencyContact[]> {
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
    const existing = await this.getContacts();
    const next: EmergencyContact[] = [
      ...existing,
      { ...contact, id: `cnt_${Date.now()}` },
    ];
    await this.saveContacts(next);
    return next;
  },

  async removeContact(id: string): Promise<EmergencyContact[]> {
    const existing = await this.getContacts();
    const next = existing.filter((c) => c.id !== id);
    await this.saveContacts(next);
    return next;
  },
};
