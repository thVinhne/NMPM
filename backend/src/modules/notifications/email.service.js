import { EmailSendError, EmailUnknownError } from './adapter.js';
import { claim, finish } from './email.repository.js';
import { renderEmail } from './templates.js';

async function deliver(adapter, job) {
  let timer;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new EmailUnknownError('TIMEOUT')), 10000);
    });
    const message = { ...renderEmail(job.kind, job.content), to: job.recipient, idempotencyKey: String(job.id) };
    const { providerRequestId } = await Promise.race([adapter.send(message), timeout]);
    return { status: 'ACCEPTED', result: 'ACCEPTED', providerId: providerRequestId?.slice(0, 100) };
  } catch (error) {
    // Chỉ lấy mã lỗi: thông báo lỗi SMTP có thể chứa địa chỉ người nhận.
    const known = error instanceof EmailSendError || error instanceof EmailUnknownError;
    const code = error.cause?.responseCode ?? error.cause?.code ?? (known ? error.message : error.name);
    if (error instanceof EmailSendError) {
      return { status: job.attempt_count < 4 ? 'PENDING' : 'UNSENT', result: 'ERROR', error: 'SEND_FAILED', code };
    }
    return { status: 'UNKNOWN', result: 'UNKNOWN', error: 'DELIVERY_UNKNOWN', code };
  } finally {
    clearTimeout(timer);
  }
}

export async function processDueEmails({ db, adapter, clock, logger = console }) {
  const now = clock.now();
  const jobs = await db.withTransaction(client => claim(client, now, new Date(+now + 60000)));
  await Promise.all(jobs.map(async job => {
    const outcome = await deliver(adapter, job);
    if (outcome.result !== 'ACCEPTED') {
      logger.warn({ task: 'email', emailId: Number(job.id), result: outcome.result, code: outcome.code });
    }
    const endedAt = clock.now();
    if (outcome.status === 'PENDING') outcome.next = new Date(+endedAt + job.attempt_count * 10 * 60000);
    await db.withTransaction(client => finish(client, job, endedAt, outcome));
  }));
  return { processed: jobs.length };
}
