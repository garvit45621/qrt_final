import twilio from 'twilio';

// Twilio Verify handles SMS delivery, OTP expiry and one-time code consumption.
export const mobileVerification = {
  configured() {
    return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SERVICE_SID);
  },
  service() {
    return twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN, { timeout: 10000 }).verify.v2.services(process.env.TWILIO_VERIFY_SERVICE_SID);
  },
  async send(mobile) { await this.service().verifications.create({ to: mobile, channel: 'sms' }); },
  async check(mobile, code) {
    const result = await this.service().verificationChecks.create({ to: mobile, code });
    return result.status === 'approved';
  },
};
