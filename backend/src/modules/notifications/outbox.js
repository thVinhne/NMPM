import { insert } from './email.repository.js';

export function enqueue(client, { auditLogId, requestId, kind, recipient, content }) {
  return insert(client, { auditLogId, requestId, kind, recipient: recipient.trim().toLowerCase(), content });
}
