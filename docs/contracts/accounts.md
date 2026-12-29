# Quản trị tài khoản

`Account = { id, email, fullName, phone, defaultUnitName, role, status, createdAt, version, scopes: [{ campusId, buildingId }] }`. `buildingId: null` áp dụng toàn cơ sở. Chỉ STAFF có phạm vi. PATCH thay toàn bộ danh sách nếu gửi `scopes`. Khóa, mở khóa, đổi vai trò và đặt lại mật khẩu thu hồi phiên. Quản trị viên không tự khóa hoặc đổi vai trò của chính mình: trả 403 FORBIDDEN với `details.reason = SELF_CHANGE`. Mật khẩu theo [quy tắc đăng ký](auth.md).

Dấu `?` chỉ trường tùy chọn. Lỗi có dạng `{ error: { code, message, details?, correlationId } }`. Thời điểm theo ISO 8601 UTC.

## GET /api/accounts (ADMIN)

- Request `?query= (tên hoặc email, tùy chọn)`
- Response 200 `{ items: [Account] }`
- Errors 400 VALIDATION_ERROR | 401 UNAUTHENTICATED | 403 FORBIDDEN

## POST /api/accounts (ADMIN)

- Request `{ fullName, email, phone, defaultUnitName?, role: 'STAFF' | 'ADMIN', password, scopes? }`
- Response 201 `Account`
- Errors 400 VALIDATION_ERROR | 409 CONFLICT | 401 UNAUTHENTICATED | 403 FORBIDDEN

## GET /api/accounts/:id (ADMIN)

- Request không có body
- Response 200 `Account`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 401 UNAUTHENTICATED | 403 FORBIDDEN

## PATCH /api/accounts/:id (ADMIN)

- Request `{ version, fullName?, email?, phone?, defaultUnitName?, role?, scopes? }`
- Response 200 `Account`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 409 CONFLICT | 409 STALE_VERSION | 401 UNAUTHENTICATED | 403 FORBIDDEN

## POST /api/accounts/:id/lock (ADMIN)

- Request `{ version }`
- Response 200 `Account`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 409 STALE_VERSION | 401 UNAUTHENTICATED | 403 FORBIDDEN

## POST /api/accounts/:id/unlock (ADMIN)

- Request `{ version }`
- Response 200 `Account`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 409 STALE_VERSION | 401 UNAUTHENTICATED | 403 FORBIDDEN

## POST /api/accounts/:id/reset-password (ADMIN)

- Request `{ version, password }`
- Response 200 `Account`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 409 STALE_VERSION | 401 UNAUTHENTICATED | 403 FORBIDDEN
