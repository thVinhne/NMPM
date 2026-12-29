import { z } from 'zod';

const id = z.int().positive();
export const requestParams = z.object({ id: z.coerce.number().pipe(id) });

export const submission = z.object({
  operationId: z.uuid().transform((value) => value.toLowerCase()),
  holdId: id,
  unitName: z.string().trim().max(100),
  activityName: z.string().trim().min(1).max(100),
  purpose: z.string().trim().min(1).max(500),
});

export const historyQuery = z.object({
  code: z.string().trim().max(100).optional(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ['to'], message: 'Ngày kết thúc phải bằng hoặc sau ngày bắt đầu',
});

export const cancellation = z.object({
  version: z.int32().positive(),
  reason: z.string().trim().max(500).optional().transform((value) => value || undefined),
});

export const staffQuery = z.object({
  query: z.string().trim().max(100).optional(),
  unitName: z.string().trim().max(100).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ['to'], message: 'Ngày kết thúc phải bằng hoặc sau ngày bắt đầu',
});

export const staffConflictCheck = z.object({ roomId: id });
export const staffApproval = staffConflictCheck.extend({ version: z.int32().positive() });
export const staffRejection = z.object({
  version: z.int32().positive(),
  reasonType: z.enum(['INVALID_INFO', 'UNSUITABLE_ROOM', 'OTHER']),
  reason: z.string().trim().min(1).max(500),
});
