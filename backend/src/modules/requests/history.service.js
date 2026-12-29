import { addLocalDays, fromLocal } from '../../common/tz.js';
import { assertRequestOwner } from './request.service.js';
import * as repository from './request.repository.js';

// ADMIN xem chỉ đọc: tra chủ hồ sơ để dùng chung đường xem chi tiết. Chủ hồ sơ không bao giờ đổi.
export async function requestOwnerId(client, requestId) {
  return (await repository.readRequestDetail(client, requestId))?.applicantId;
}

export async function listHistory(client, applicantId, { from, to, ...filters }) {
  const items = await repository.listRequests(client, applicantId, {
    ...filters, from: from && fromLocal(from, '00:00'), until: to && fromLocal(addLocalDays(to, 1), '00:00'),
  });
  return { items: items.map(({ id, ...item }) => ({ id: Number(id), ...item })) };
}

export async function getHistory(client, applicantId, requestId) {
  await repository.useHistorySnapshot(client);
  const request = await repository.readRequestDetail(client, requestId);
  assertRequestOwner(request, applicantId);
  return expandRequestDetail(client, request);
}

export async function expandRequestDetail(client, request) {
  const { applicantId: owner, id, ...detail } = request;
  const timeline = (await repository.readTimeline(client, id)).map(({ oldRoom, newRoom, ...item }) => ({
    ...item, ...(oldRoom && { oldRoom }), ...(newRoom && { newRoom }),
  }));
  const impacts = (await repository.readImpacts(client, id)).map(({ eventId, ...item }) => ({
    eventId: Number(eventId), ...item,
  }));
  return { id: Number(id), ...detail, timeline, impacts };
}
