export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_RULE = 'Ít nhất 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt';

/** Cùng quy tắc với backend/src/modules/accounts/schemas.js. */
export function isStrongPassword(value) {
  return value.length >= 8 && /\p{Lu}/u.test(value) && /[0-9]/.test(value) && /[^\p{L}\p{N}\s]/u.test(value)
    && new TextEncoder().encode(value).length <= 72;
}
