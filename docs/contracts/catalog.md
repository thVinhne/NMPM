# Danh mục và phòng

`Room = { id, buildingId, code, name, floor, capacity, status, outOfServiceReason, version }`. Phòng ngừng hoạt động cần lý do. Thiết bị đã ngừng sử dụng không gắn mới được vào phòng (400). Đổi cơ sở của tòa đang nằm trong phạm vi quản lý trả 409 với `details.reason = BUILDING_IN_SCOPE`. `equipment` khi ghi là `[{ equipmentId, quantity }]`. Xem [xác nhận ảnh hưởng](schedules.md) trước khi thay đổi phòng.

Dấu `?` chỉ trường tùy chọn. Lỗi có dạng `{ error: { code, message, details?, correlationId } }`. Thời điểm theo ISO 8601 UTC.

## GET /api/campuses (Đã đăng nhập)

- Request không có body
- Response 200 `{ items: [{ id, code, name }] }`
- Errors 401 UNAUTHENTICATED

## POST /api/campuses (ADMIN)

- Request `{ code, name }`
- Response 201 `{ id, code, name }`
- Errors 400 VALIDATION_ERROR | 409 CONFLICT | 401 UNAUTHENTICATED | 403 FORBIDDEN

## PATCH /api/campuses/:id (ADMIN)

- Request `{ code?, name? }`
- Response 200 `{ id, code, name }`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 409 CONFLICT | 401 UNAUTHENTICATED | 403 FORBIDDEN

## GET /api/buildings (Đã đăng nhập)

- Request không có body
- Response 200 `{ items: [{ id, campusId, code, name }] }`
- Errors 401 UNAUTHENTICATED

## POST /api/buildings (ADMIN)

- Request `{ campusId, code, name }`
- Response 201 `{ id, campusId, code, name }`
- Errors 400 VALIDATION_ERROR | 409 CONFLICT | 401 UNAUTHENTICATED | 403 FORBIDDEN

## PATCH /api/buildings/:id (ADMIN)

- Request `{ campusId?, code?, name? }`
- Response 200 `{ id, campusId, code, name }`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 409 CONFLICT | 401 UNAUTHENTICATED | 403 FORBIDDEN

## GET /api/equipment (Đã đăng nhập)

- Request không có body
- Response 200 `{ items: [{ id, name, active }] }`
- Errors 401 UNAUTHENTICATED

## POST /api/equipment (ADMIN)

- Request `{ name, active }`
- Response 201 `{ id, name, active }`
- Errors 400 VALIDATION_ERROR | 409 CONFLICT | 401 UNAUTHENTICATED | 403 FORBIDDEN

## PATCH /api/equipment/:id (ADMIN)

- Request `{ name?, active? }`
- Response 200 `{ id, name, active }`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 409 CONFLICT | 401 UNAUTHENTICATED | 403 FORBIDDEN

## GET /api/rooms (Đã đăng nhập)

- Request `?query=&buildingId=&status=`
- Response 200 `{ items: [Room] }`
- Errors 400 VALIDATION_ERROR | 401 UNAUTHENTICATED

## GET /api/rooms/:id (Đã đăng nhập)

- Request không có body
- Response 200 `{ ...Room, equipment: [{ equipmentId, name, quantity }] }`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 401 UNAUTHENTICATED

## POST /api/rooms (ADMIN)

- Request `{ buildingId, code, name, floor, capacity, status?, outOfServiceReason?, equipment? }`
- Response 201 `Room`
- Errors 400 VALIDATION_ERROR | 409 CONFLICT | 404 NOT_FOUND | 401 UNAUTHENTICATED | 403 FORBIDDEN

## PATCH /api/rooms/:id (ADMIN)

- Request `{ version, buildingId?, code?, name?, floor?, capacity?, status?, outOfServiceReason?, equipment?, confirmedImpact? }`
- Response 200 `{ ...Room, impactEventId? }`
- Errors 400 VALIDATION_ERROR | 409 CONFLICT | 404 NOT_FOUND | 409 STALE_VERSION | 401 UNAUTHENTICATED | 403 FORBIDDEN
