# Hồ sơ của người đăng ký

Định dạng lỗi, thời điểm và `EquipmentNeed` theo [hợp đồng đặt phòng](booking.md). Mọi thao tác trên một hồ sơ yêu cầu quyền sở hữu, trừ việc ADMIN được xem chi tiết (chỉ đọc).

- `RequestStatus` = `PENDING | APPROVED | REJECTED | CANCELLED`.
- `RoomRef` = `{ id, code, name, buildingId, floor }`.
- `RequestSummary` = `{ id, code, status: RequestStatus, unitName, activityName, startsAt, endsAt, submittedAt, currentRoom: RoomRef, needsManualHandling, version }`.
- `RequestDetail` = `RequestSummary` cộng `{ purpose, attendeeCount, dayPartCode, equipment: EquipmentNeed[], initialRoom: RoomRef, rejectReasonType: string | null, rejectReason: string | null, timeline: TimelineEntry[], impacts: RequestImpact[] }`.
- `TimelineEntry` = `{ action, occurredAt, reason: string | null, oldRoom?: RoomRef, newRoom?: RoomRef }`. `action` là `SUBMIT`, `APPROVE`, `REJECT`, `ROOM_CHANGE` hoặc `CANCEL`. Xếp tăng dần theo thời gian.
- `RequestImpact` = `{ eventId, room: RoomRef, status, summary, recordedAt, resolvedAt: string | null, resolution: string | null }`. `status` là `MONITORING` hoặc `RESOLVED`. `needsManualHandling` phản ánh việc còn ít nhất một ảnh hưởng `MONITORING`.

## POST /api/requests (APPLICANT)

- Request `{ operationId, holdId, unitName, activityName, purpose }`. `operationId` là UUID do client tạo và giữ nguyên khi thử lại cùng nội dung. `unitName` và `activityName` tối đa 100 ký tự, `purpose` tối đa 500 ký tự. `activityName` và `purpose` phải có nội dung sau khi bỏ khoảng trắng đầu/cuối.
- Response `201 { id, code, status: 'PENDING', version }` khi tạo. `200` cùng dữ liệu khi gửi lại cùng `operationId` và cùng nội dung.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT` (`HOLD_EXPIRED`, `OPERATION_REUSED`, `ROOM_UNSUITABLE`, `ROOM_BUSY`, `START_TIME_PASSED`), `422 UNDETERMINED`.

## GET /api/requests (APPLICANT)

- Request query `{ code?, status?: RequestStatus, from?, to? }`. `from`/`to` là ngày sử dụng `YYYY-MM-DD` theo giờ địa phương, lọc bao gồm ngày biên.
- Response `200 { items: RequestSummary[] }`, mới gửi nhất đứng đầu.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`.

## GET /api/requests/:id (APPLICANT; ADMIN chỉ xem)

- Request không có body.
- Response `200 RequestDetail`, luôn có hai mảng `timeline` và `impacts`.
- APPLICANT chỉ xem hồ sơ của mình. ADMIN xem được mọi hồ sơ nhưng không được hủy hay sửa; STAFF dùng `/api/staff/requests/:id`.
- Errors `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`.

## POST /api/requests/:id/cancel (APPLICANT)

- Request `{ version, reason? }`. Lý do tối đa 500 ký tự. Hồ sơ đã duyệt chỉ được hủy khi còn ít nhất 24 giờ trước giờ bắt đầu.
- Response `200 { id, status: 'CANCELLED', version }`. Gửi lại khi hồ sơ đã hủy trả trạng thái hiện tại.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN` (quá hạn hủy có `details.reason = 'CANCEL_WINDOW_CLOSED'`), `404 NOT_FOUND`, `409 STALE_VERSION`, `409 CONFLICT` (`REQUEST_NOT_CANCELLABLE`).
