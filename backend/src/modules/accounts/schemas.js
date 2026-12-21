import { z } from 'zod';

export const text = z.string().trim().min(1).max(100).regex(/^[^\0]+$/);
export const email = z.string().trim().toLowerCase().max(100).email();
export const password = z.string().min(8).regex(/\p{Lu}/u).regex(/[0-9]/).regex(/[^\p{L}\p{N}\s]/u)
  .refine(value => Buffer.byteLength(value) <= 72, 'Mật khẩu tối đa 72 byte');
export const register = z.strictObject({ fullName: text, email, phone: text, unitName: text, password });
export const login = z.strictObject({
  email, password: z.string().min(1).refine(value => Buffer.byteLength(value) <= 72),
});
