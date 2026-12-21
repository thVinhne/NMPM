# Xử lý hồ sơ của cán bộ

Định dạng lỗi và kiểu `Room` theo [hợp đồng đặt phòng](booking.md). Kiểu `RequestSummary` và `RequestDetail` theo [hợp đồng hồ sơ](requests.md). Cán bộ chỉ thao tác với hồ sơ và phòng thuộc phạm vi được giao.

## GET /api/staff/requests (STAFF)

- Request query `{ query?, unitName?, from?, to? }`. `query` tìm theo mã hồ sơ hoặc tên hoạt động. `from`/`to` là ngày sử dụng `YYYY-MM-DD` theo giờ địa phương.
- Response `200 { items: RequestSummary[] }`. Chỉ gồm hồ sơ `PENDING` thuộc phạm vi, gửi sớm nhất đứng đầu.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`.

## GET /api/staff/requests/:id (STAFF)

- Request không có body.
- Response `200 RequestDetail` kèm `{ applicant: { id, fullName, email, phone } }`.
- Errors `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`.

## POST /api/staff/requests/:id/conflict-check (STAFF)

- Request `{ roomId }`.
- Response `200 { result, conflicts: [{ kind, startsAt, endsAt }], suggestions: Room[] }`. `result` là `NO_CONFLICT`, `CONFLICT` hoặc `UNDETERMINED`. `kind` là `CLASS`, `EXAM`, `BLOCK` hoặc `BOOKING`. `UNDETERMINED` trả `conflicts: []`. Phòng thay thế thuộc phạm vi của cán bộ, xếp theo sức chứa sát nhu cầu rồi theo mã phòng.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`.

## POST /api/staff/requests/:id/approve (STAFF)

- Request `{ roomId, version }`.
- Response `200 { id, status: 'APPROVED', currentRoomId, version }`.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 STALE_VERSION`, `409 CONFLICT` (`REQUEST_NOT_PENDING`, `BOOKING_INACTIVE`, `START_TIME_PASSED`, `ROOM_UNSUITABLE`, `ROOM_BUSY`), `422 UNDETERMINED`.

## POST /api/staff/requests/:id/reject (STAFF)

- Request `{ reasonType, reason, version }`. `reasonType` là `INVALID_INFO`, `UNSUITABLE_ROOM` hoặc `OTHER`. `reason` phải có nội dung và dài tối đa 500 ký tự.
- Response `200 { id, status: 'REJECTED', version }`.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 STALE_VERSION`, `409 CONFLICT` (`REQUEST_NOT_PENDING`).
