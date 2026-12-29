# Lịch, khoảng chặn và cấu hình

`date` theo YYYY-MM-DD tại Việt Nam. `confirmedImpact` là kết quả xem trước. Nếu số lượng thay đổi, trả 409 CONFLICT với `details.reason = IMPACT_CHANGED` và số mới. Lịch có thể thay cặp thời điểm bằng `slots: { date, kind: "THEORY", fromPeriod, toPeriod }` hoặc `{ date, kind: "PRACTICE", shift }` với `shift` thuộc MORNING_1, MORNING_2, AFTERNOON_1, AFTERNOON_2. Đặt `active: false` để rút lịch hoặc bỏ chặn. Khi một thay đổi (kể cả sửa phòng hoặc xác nhận lịch) làm phòng và khung giờ của hồ sơ đang bị ảnh hưởng hợp lệ trở lại, hệ thống tự gỡ cờ và gửi email `RESTORED` cho hồ sơ đã duyệt. Ảnh hưởng gắn với sự cố do cán bộ khôi phục.

Dấu `?` chỉ trường tùy chọn. Lỗi có dạng `{ error: { code, message, details?, correlationId } }`. Thời điểm theo ISO 8601 UTC.

## GET /api/schedules (ADMIN)

- Request `?roomId=&date=`
- Response 200 `{ items: [{ id, roomId, kind, content, startsAt, endsAt, active, version }] }`
- Errors 400 VALIDATION_ERROR | 401 UNAUTHENTICATED | 403 FORBIDDEN

## POST /api/schedules (ADMIN)

- Request `{ roomId, kind, content, startsAt, endsAt, repeatWeeks?, confirmedImpact? }`
- Response 201 `{ items: [{ id, roomId, kind, content, startsAt, endsAt, active, version }], impactEventId? }`
- Errors 400 VALIDATION_ERROR | 409 CONFLICT | 404 NOT_FOUND | 401 UNAUTHENTICATED | 403 FORBIDDEN

## PATCH /api/schedules/:id (ADMIN)

- Request `{ version, kind?, content?, startsAt?, endsAt?, active?, confirmedImpact? }`
- Response 200 `{ id, roomId, kind, content, startsAt, endsAt, active, version, impactEventId? }`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 409 CONFLICT | 409 STALE_VERSION | 401 UNAUTHENTICATED | 403 FORBIDDEN

## GET /api/room-blocks (ADMIN)

- Request `?roomId=&date=`
- Response 200 `{ items: [{ id, roomId, blockType, reason, incidentId, startsAt, endsAt, active, version }] }`
- Errors 400 VALIDATION_ERROR | 401 UNAUTHENTICATED | 403 FORBIDDEN

## POST /api/room-blocks (ADMIN)

- Request `{ roomId, blockType, reason, startsAt, endsAt, confirmedImpact? }`
- Response 201 `{ id, roomId, blockType, reason, incidentId, startsAt, endsAt, active, version, impactEventId? }`
- Errors 400 VALIDATION_ERROR | 409 CONFLICT | 404 NOT_FOUND | 401 UNAUTHENTICATED | 403 FORBIDDEN

## PATCH /api/room-blocks/:id (ADMIN)

- Request `{ version, blockType?, reason?, startsAt?, endsAt?, active?, confirmedImpact? }`
- Response 200 `{ id, roomId, blockType, reason, incidentId, startsAt, endsAt, active, version, impactEventId? }`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 409 CONFLICT | 409 STALE_VERSION | 401 UNAUTHENTICATED | 403 FORBIDDEN

## GET /api/schedule-coverage (ADMIN)

- Request `?roomId=&date=`
- Response 200 `{ roomId, date, classComplete, examComplete }`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 401 UNAUTHENTICATED | 403 FORBIDDEN

## PUT /api/schedule-coverage (ADMIN)

- Request `{ roomId, date, classComplete, examComplete }`
- Response 200 `{ roomId, date, classComplete, examComplete }`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 401 UNAUTHENTICATED | 403 FORBIDDEN

## GET /api/config/hold-minutes (ADMIN)

- Request không có body
- Response 200 `{ valueMinutes, version }`
- Errors 401 UNAUTHENTICATED | 403 FORBIDDEN

## PUT /api/config/hold-minutes (ADMIN)

- Request `{ valueMinutes, version }`
- Response 200 `{ valueMinutes, version }`
- Errors 400 VALIDATION_ERROR | 409 STALE_VERSION | 401 UNAUTHENTICATED | 403 FORBIDDEN

## POST /api/impact-preview (ADMIN)

- Request `{ kind: 'ROOM' | 'SCHEDULE' | 'BLOCK', roomId, startsAt, endsAt: string | null, unsuitableFor?: { capacity?, equipment?: [{ equipmentId, quantity }] }, repeatWeeks?, id?, active? }`. `repeatWeeks` chỉ dùng khi thêm lịch mới; `id` là lịch hoặc khoảng chặn đang sửa, kèm `active` nếu đổi trạng thái. Lượt đặt đã qua giờ không được tính
- Response 200 `{ invalidatedHolds, pending, approved }`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 401 UNAUTHENTICATED | 403 FORBIDDEN
