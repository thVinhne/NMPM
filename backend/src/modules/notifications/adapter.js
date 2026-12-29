import nodemailer from 'nodemailer';

export class EmailSendError extends Error {}
export class EmailUnknownError extends Error {}

// Lỗi xảy ra trước khi gửi được nội dung thư nên thử lại không sợ trùng. nodemailer đổi error.code
// thành ESOCKET/EDNS, vì vậy nhận biết giai đoạn kết nối qua syscall và thông báo.
const notConnected = error => ['connect', 'getaddrinfo'].includes(error.syscall)
  || ['Connection timeout', 'Greeting never received'].includes(error.message);

export function createSmtpAdapter({ host, port, from }) {
  const transport = nodemailer.createTransport({
    host, port, connectionTimeout: 4000, greetingTimeout: 4000, socketTimeout: 10000,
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
        if (error.responseCode >= 400 || ['EAUTH', 'EENVELOPE'].includes(error.code) || notConnected(error)) {
          throw new EmailSendError('SMTP_REJECTED', { cause: error });
        }
        throw new EmailUnknownError('SMTP_UNKNOWN', { cause: error });
      }
    },
  };
}
