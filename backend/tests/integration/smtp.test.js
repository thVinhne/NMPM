import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { createSmtpAdapter } from '../../src/modules/notifications/adapter.js';

const url = 'http://127.0.0.1:8025/api/v1/messages';
const available = await fetch(url, { signal: AbortSignal.timeout(1000) }).then(r => r.ok, () => false);

it.skipIf(!available)('delivers to local Mailpit', async () => {
  const adapter = createSmtpAdapter({ host: '127.0.0.1', port: 1025, from: 'sender@example.test' });
  const subject = 'Kiểm thử ' + randomUUID();
  const result = await adapter.send({ to: 'test@example.test', subject, text: 'Thử gửi', idempotencyKey: randomUUID() });
  expect(result.providerRequestId).toBeTruthy();
  await expect.poll(async () => (await (await fetch(url)).json()).messages.map(m => m.Subject)).toContain(subject);
});
