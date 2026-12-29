import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { listEmails, getEmail } from './email.repository.js';

const status = z.enum(['PENDING', 'SENDING', 'ACCEPTED', 'UNSENT', 'UNKNOWN']);
const filters = z.object({
  status: z.string().transform(value => value.split(',')).pipe(z.array(status)).default(['UNSENT', 'UNKNOWN']),
});
const params = z.object({ id: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().positive()) });

export function routes({ db, middleware }) {
  const router = Router();
  const { requireAuth, requireRole, validate } = middleware;
  router.use('/emails', requireAuth, requireRole('ADMIN'));
  router.get('/emails', validate(filters, 'query'), async (req, res, next) => {
    try {
      res.json({ items: await listEmails(db, req.query.status) });
    } catch (error) {
      next(error);
    }
  });
  router.get('/emails/:id', validate(params, 'params'), async (req, res, next) => {
    try {
      const email = await getEmail(db, req.params.id);
      if (!email) throw new AppError('NOT_FOUND', 404, 'Không tìm thấy email');
      res.json(email);
    } catch (error) {
      next(error);
    }
  });
  return router;
}
