import { SosLocation } from '../types/sos';

const GREEN_ID_INSTANCE = '710722817720';
const GREEN_API_TOKEN = '86a3d3e14e8f400f9628d5bdc574bf571598c814213949bc9b';
const GREEN_API_URL = `https://api.green-api.com/waInstance${GREEN_ID_INSTANCE}/sendMessage/${GREEN_API_TOKEN}`;

function toChatId(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) return null;
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `${normalized}@c.us`;
}

export const whatsappService = {
  async sendSosAlert(params: {
    studentName: string;
    studentId: string;
    location: SosLocation | null;
    phones: string[];
  }): Promise<void> {
    const locUrl = params.location
      ? `https://maps.google.com/?q=${params.location.latitude},${params.location.longitude}`
      : 'Location unavailable (BMSIT Campus)';

    const message = `🚨 *SURAKSHA SOS ALERT* 🚨\n\n*Student:* ${params.studentName} (${params.studentId})\n*Location:* ${locUrl}\n\nPlease check on them immediately.`;

    const chatIds = params.phones
      .map(toChatId)
      .filter((id): id is string => Boolean(id));

    await Promise.allSettled(
      chatIds.map((chatId) =>
        fetch(GREEN_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId, message }),
        })
      )
    );
  },
};
