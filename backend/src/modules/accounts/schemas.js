import { z } from 'zod';

export const text = z.string().trim().min(1).max(100).regex(/^[^\0]+$/);
export const email = z.string().trim().toLowerCase().max(100).email();
export const password = z.string().min(8).regex(/\p{Lu}/u).regex(/[0-9]/).regex(/[^\p{L}\p{N}\s]/u)
  .refine(value => Buffer.byteLength(value) <= 72, 'Mật khẩu tối đa 72 byte');
export const register = z.strictObject({ fullName: text, email, phone: text, unitName: text, password });
export const login = z.strictObject({
  email, password: z.string().min(1).refine(value => Buffer.byteLength(value) <= 72),
});

const id = z.number().int().positive();
const scopes = z.array(z.strictObject({ campusId: id, buildingId: id.nullable().default(null) }));
const role = z.enum(['STAFF', 'ADMIN']);
const version = z.number().int().positive();
export const params = z.object({ id: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(id) });
export const search = z.object({ query: z.string().trim().max(100).regex(/^[^\0]*$/).default('') });
export const create = z.strictObject({
  email, fullName: text, phone: text, defaultUnitName: text.nullable().optional(),
  role, password, scopes: scopes.default([]),
});
export const update = create.omit({ password: true, scopes: true }).partial().extend({
  version, role: z.enum(['STAFF', 'ADMIN', 'APPLICANT']).optional(), scopes: scopes.optional(),
}).refine(data => Object.keys(data).length > 1, 'Thiếu trường cần cập nhật');
export const changeStatus = z.strictObject({ version });
export const resetPassword = z.strictObject({ version, password });
