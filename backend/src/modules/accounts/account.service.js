import bcrypt from 'bcrypt';
import { AppError } from '../../common/errors.js';
import * as accounts from './account.repository.js';
import { createSession, revokeAllSessions } from './session.service.js';

// bcrypt chạy trước giao dịch: không giữ kết nối hay khóa dòng trong lúc băm.
export const hashPassword = password => bcrypt.hash(password, 10);

export async function registerAccount(client, input, hash) {
  const account = await accounts.insert(client, {
    ...input, role: 'APPLICANT', defaultUnitName: input.unitName,
  }, hash);
  const { id, email, fullName, role } = account;
  return { id, email, fullName, role };
}

// Also perform a bcrypt comparison for unknown addresses.
const dummyHash = bcrypt.hash('unused', 10);

const wrongCredentials = () => new AppError('UNAUTHENTICATED', 401, 'Email hoặc mật khẩu chưa đúng');

export async function verifyPassword(db, { email, password }) {
  const hash = await accounts.passwordHash(db, email);
  const matches = await bcrypt.compare(password, hash ?? await dummyHash);
  if (!hash || !matches) throw wrongCredentials();
  return hash;
}

export async function login(client, { email }, verifiedHash, now, ttlHours) {
  const account = await accounts.credentials(client, email);
  // Mật khẩu có thể vừa được đặt lại sau khi đã kiểm tra.
  if (!account || account.passwordHash !== verifiedHash) throw wrongCredentials();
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

export async function detail(client, id) {
  const [account] = await accounts.list(client, '', id);
  if (!account) throw new AppError('NOT_FOUND', 404, 'Không tìm thấy tài khoản');
  return account;
}

async function setScopes(client, account, scopes) {
  const invalid = new AppError('VALIDATION_ERROR', 400, 'Phạm vi không hợp lệ', {
    fields: [{ path: 'scopes', message: 'Kiểm tra vai trò, cơ sở và tòa nhà' }],
  });
  if (account.role !== 'STAFF' && scopes.length) throw invalid;
  try {
    await accounts.replaceScopes(client, account.id, scopes);
  } catch (error) {
    if (['23503', '23505'].includes(error.code)) throw invalid;
    throw error;
  }
}

export async function createAccount(client, input) {
  const account = await accounts.insert(client, input, await bcrypt.hash(input.password, 10));
  await setScopes(client, account, input.scopes);
  return detail(client, account.id);
}

export async function changeAccount(client, actorId, id, input, action, now) {
  await accounts.lockForChange(client, id);
  // Người thao tác có thể vừa bị khóa hoặc hạ vai trò trong lúc chờ khóa dòng.
  const actor = await accounts.get(client, actorId);
  if (actor.role !== 'ADMIN' || actor.status !== 'ACTIVE') {
    throw new AppError('FORBIDDEN', 403, 'Không đủ quyền');
  }
  const before = await detail(client, id);
  if (input.version !== before.version) {
    throw new AppError('STALE_VERSION', 409, 'Tài khoản đã thay đổi, vui lòng tải lại');
  }
  const data = { ...before, ...input };
  if (action === 'LOCK') data.status = 'LOCKED';
  if (action === 'UNLOCK') data.status = 'ACTIVE';
  const roleChanged = data.role !== before.role;
  // Không tự khóa hay đổi vai trò: nhờ vậy hệ thống luôn còn ít nhất một ADMIN hoạt động.
  if (id === actorId && (action === 'LOCK' || roleChanged)) {
    throw new AppError('FORBIDDEN', 403, 'Không thể tự khóa hoặc đổi vai trò của chính mình', {
      reason: 'SELF_CHANGE',
    });
  }
  const hash = action === 'RESET_PASSWORD' ? await bcrypt.hash(input.password, 10) : null;
  await accounts.update(client, data, hash);
  if (input.scopes || roleChanged) await setScopes(client, data, input.scopes ?? []);
  if (roleChanged || action !== 'UPDATE_ACCOUNT') await revokeAllSessions(client, id, now);
  return { before, after: await detail(client, id) };
}
