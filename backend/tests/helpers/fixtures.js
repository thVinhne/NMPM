import { query } from '../../src/config/db.js';

/** Băm bcrypt (cost 4) cố định của mật khẩu thô Abc@12345, dùng chung cho mọi tài khoản test. */
export const TEST_PASSWORD = 'Abc@12345';
export const TEST_PASSWORD_HASH = '$2b$04$.tCnPZdHzq0.wPrb6sW0z.wzJza2Ln6fmYfLlRUn9clK1YA7.XOIq';

let accountSeq = 0;

export async function createAccount(overrides = {}) {
  accountSeq += 1;
  const row = {
    email: `user${accountSeq}@example.com`,
    password_hash: TEST_PASSWORD_HASH,
    full_name: `Người dùng ${accountSeq}`,
    phone: '0900000000',
    role: 'APPLICANT',
    ...overrides,
  };
  const { rows } = await query(
    `INSERT INTO account (email, password_hash, full_name, phone, role${row.status ? ', status' : ''})
     VALUES ($1, $2, $3, $4, $5${row.status ? ', $6' : ''})
     RETURNING id, email, role, status`,
    [row.email, row.password_hash, row.full_name, row.phone, row.role, ...(row.status ? [row.status] : [])],
  );
  return rows[0];
}
