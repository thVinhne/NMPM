# Sự cố và hồ sơ bị ảnh hưởng

Định dạng lỗi theo [hợp đồng đặt phòng](booking.md). `RequestStatus` và `RoomRef` theo [hợp đồng hồ sơ](requests.md). Cán bộ chỉ xem và xử lý dữ liệu thuộc phạm vi được giao.

- `Incident` = `{ id, eventId, room: RoomRef, startsAt, endsAt, description, status, recordedAt, resolvedAt: string | null, version }`. `status` là `UNRESOLVED` hoặc `RESOLVED`.
- `Impact` = `{ eventId, requestId, requestCode, requestStatus: RequestStatus, room: RoomRef, startsAt, endsAt, summary, status: 'MONITORING' }`.

## GET /api/incidents (STAFF)

- Request query `{ eventId? }`, nếu có thì lọc theo sự kiện ảnh hưởng.
- Response `200 { items: Incident[] }`.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`.

## POST /api/incidents (STAFF)

- Request `{ roomId, startsAt, endsAt, description, eventId? }`. `endsAt` phải sau `startsAt`. `description` phải có nội dung và dài tối đa 500 ký tự. Gửi `eventId` khi mở luồng từ một sự kiện ảnh hưởng đã có.
- Response `201 { incidentId, eventId, impact: { invalidatedHolds, pendingRequestIds: number[], approvedRequestIds: number[] } }`.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT` (`INCIDENT_ALREADY_LINKED`).

## POST /api/incidents/:id/restore (STAFF)

- Request `{ version, restoreFrom, restoreTo }`. `restoreTo` phải sau `restoreFrom`.
- Response `200 { id, status, version, results: [{ requestId, resolution }] }`. `status` là `UNRESOLVED` khi sự cố còn khoảng chặn đang hiệu lực, `RESOLVED` khi đã gỡ hết. `resolution` là `RESTORED` hoặc `MONITORING` nếu còn nguyên nhân chặn khác. `results` có thể rỗng.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 STALE_VERSION`, `409 CONFLICT` (`RESTORE_WINDOW_MISMATCH`), `422 UNDETERMINED`.

## GET /api/impacts (STAFF)

- Request query `{ eventId? }`, nếu có thì lọc theo sự kiện ảnh hưởng.
- Response `200 { items: Impact[] }`. Chỉ gồm ảnh hưởng còn `MONITORING`.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`.

## POST /api/impacts/:requestId/change-room (STAFF)

- Request `{ newRoomId, reason, version }`. `reason` phải có nội dung và dài tối đa 500 ký tự.
- Response `200 { id, status: 'APPROVED', currentRoomId, version }`. Giữ nguyên ngày giờ sử dụng.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 STALE_VERSION`, `409 CONFLICT` (`ROOM_BUSY`, `ROOM_UNSUITABLE`, `REQUEST_NOT_AFFECTED`, `BOOKING_INACTIVE`, `BOOKING_ENDED`), `422 UNDETERMINED`.
