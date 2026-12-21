import bcrypt from 'bcrypt';
import { AppError } from '../../common/errors.js';
import * as accounts from './account.repository.js';
import { createSession } from './session.service.js';

export async function registerAccount(client, input) {
  const account = await accounts.insert(client, {
    ...input, role: 'APPLICANT', defaultUnitName: input.unitName,
  }, await bcrypt.hash(input.password, 10));
  const { id, email, fullName, role } = account;
  return { id, email, fullName, role };
}

// Also perform a bcrypt comparison for unknown addresses.
const dummyHash = bcrypt.hash('unused', 10);

export async function login(client, { email, password }, now, ttlHours) {
  const account = await accounts.credentials(client, email);
  const matches = await bcrypt.compare(password, account?.passwordHash ?? await dummyHash);
  if (!account || !matches) {
    throw new AppError('UNAUTHENTICATED', 401, 'Email hoặc mật khẩu chưa đúng');
  }
  if (account.status === 'LOCKED') {
    throw new AppError('FORBIDDEN', 403, 'Tài khoản bị khóa', { reason: 'ACCOUNT_LOCKED' });
  }
  const { id, fullName, role } = account;
  const session = await createSession(client, id, now, ttlHours);
  return { user: { id, fullName, role }, session };
}

export async function profile(client, accountId) {
  const { id, email, fullName, phone, defaultUnitName, role } = await accounts.get(client, accountId);
  return { id, email, fullName, phone, defaultUnitName, role };
}
