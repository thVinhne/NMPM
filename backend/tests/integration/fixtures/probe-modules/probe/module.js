// Mô-đun giả chỉ dùng cho test app.test.js: tạo các route cố ý gây từng loại lỗi.
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../../../../src/common/errors.js';

export const name = 'probe';
export const dependsOn = [];

export function build(ctx) {
  const router = Router();
  const schema = z.object({ password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự') });

  router.get('/probe/app-error', () => {
    throw new AppError('FORBIDDEN', 403, 'x');
  });
  router.post('/probe/validate', ctx.middleware.validate(schema, 'body'), (req, res) => {
    res.json({ ok: true });
  });
  router.get('/probe/boom', () => {
    throw new Error('secret internal detail');
  });

  return { router };
}
