import { z } from 'zod';
import { confirmedImpact, edit, id, positive, queryId, text } from './schemas.js';
import { slots, weeks } from './slot-conversion.js';
import { required } from './room.service.js';
import * as repo from './schedule.repository.js';
import * as service from './schedule.service.js';

const date = z.iso.date();
const lookup = z.object({ roomId: queryId, date });
const flags = z.strictObject({ classComplete: z.boolean(), examComplete: z.boolean() });
const time = z.iso.datetime({ offset: true }).transform(value => new Date(value));
const schedule = z.strictObject({
  confirmedImpact,
  roomId: id, kind: z.enum(['CLASS', 'EXAM']), content: text,
  startsAt: time.optional(), endsAt: time.optional(), slots: slots.optional(), coverage: flags.optional(),
});
const block = z.strictObject({
  confirmedImpact,
  roomId: id, blockType: z.enum(['MAINTENANCE', 'OTHER']), reason: text, startsAt: time, endsAt: time,
});
const periodOrTimes = data => !data.slots || (!data.startsAt && !data.endsAt);

export function mountSchedules(router, { requireAuth, admin, byId, body, query, handle }) {
  const guards = [requireAuth, admin];
  for (const [path, table, schema] of [
    ['/schedules', 'class_exam_schedule', schedule], ['/room-blocks', 'room_block', block],
  ]) {
    const create = schema === schedule
      ? schedule.extend({ repeatWeeks: weeks.optional() }).refine(periodOrTimes)
        .refine(data => data.slots || (data.startsAt && data.endsAt))
      : block;
    const patch = edit(schema.omit({ roomId: true }).extend({ active: z.boolean() })).refine(periodOrTimes);
    const write = handle(ctx => service.write(ctx, table));
    router.get(path, ...guards, query(lookup.partial()), handle(async ({ client, req }) => ({
      items: await repo.list(client, table, req.query),
    })));
    router.post(path, ...guards, body(create), write);
    router.patch(path + '/:id', ...guards, byId, body(patch), write);
  }
  router.get('/schedule-coverage', ...guards, query(lookup),
    handle(async ({ client, req }) => required(await repo.coverage(client, req.query))));
  router.put('/schedule-coverage', ...guards, body(flags.extend({ roomId: id, date })),
    handle(ctx => service.confirmCoverage(ctx, ctx.req.body)));
  router.get('/config/hold-minutes', ...guards, handle(async ({ client }) => required(await repo.config(client))));
  router.put('/config/hold-minutes', ...guards, body(z.strictObject({ valueMinutes: positive, version: positive })),
    handle(service.updateConfig));
}
