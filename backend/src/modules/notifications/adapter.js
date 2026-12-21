import nodemailer from 'nodemailer';

export class EmailSendError extends Error {}
export class EmailUnknownError extends Error {}

export function createSmtpAdapter({ host, port, from }) {
  const transport = nodemailer.createTransport({
    host, port, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 10000,
  });
  return {
    async send({ to, subject, text, idempotencyKey }) {
      try {
        const info = await transport.sendMail({
          from, to: { address: to }, subject, text,
          messageId: '<outbox-' + idempotencyKey + '@roombooking.local>',
        });
        if (!info.accepted?.length) throw new EmailSendError('SMTP_REJECTED');
        return { providerRequestId: info.messageId };
      } catch (error) {
        if (error instanceof EmailSendError) throw error;
        // Never replay DATA when the server may have accepted it before disconnecting.
        if (error.responseCode >= 400 || ['ECONNREFUSED', 'ENOTFOUND', 'EAUTH', 'EENVELOPE'].includes(error.code)) {
          throw new EmailSendError('SMTP_REJECTED');
        }
        throw new EmailUnknownError('SMTP_UNKNOWN');
      }
    },
  };
}
