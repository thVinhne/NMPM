import { z } from 'zod';

const id = z.int().positive();

export const submission = z.object({
  operationId: z.uuid().transform((value) => value.toLowerCase()),
  holdId: id,
  unitName: z.string().trim().max(100),
  activityName: z.string().trim().min(1).max(100),
  purpose: z.string().trim().min(1).max(500),
});
