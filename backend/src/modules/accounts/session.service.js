import { createHash, randomBytes } from 'node:crypto';
import * as sessions from './session.repository.js';

const digest = token => createHash('sha256').update(token).digest('hex');

export async function createSession(client, accountId, now, ttlHours = 24) {
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(now.getTime() + ttlHours * 3600000);
  await sessions.insert(client, accountId, digest(token), now, expiresAt);
  return { token, expiresAt };
}

export async function findActiveSession(client, token, now) {
  if (!token || typeof token !== 'string') return null;
  const account = await sessions.activeAccount(client, digest(token), now);
  return account ? { account } : null;
}

export async function revokeAllSessions(client, accountId, now) {
  return (await sessions.revoke(client, accountId, now)).rowCount;
}

export function revokeSession(client, accountId, token, now) {
  return sessions.revoke(client, accountId, now, digest(token));
}

export function cookieOptions() {
  return { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' };
}
