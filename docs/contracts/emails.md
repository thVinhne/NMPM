# Theo dõi email

`Email = { id, auditLogId, requestId, kind, recipient, status, attemptCount, createdAt, nextAttemptAt, acceptedAt, lastError }`. Mặc định lọc UNSENT và UNKNOWN. Có thể lọc thêm PENDING, SENDING hoặc ACCEPTED.

Dấu `?` chỉ trường tùy chọn. Lỗi có dạng `{ error: { code, message, details?, correlationId } }`. Thời điểm theo ISO 8601 UTC.

## GET /api/emails (ADMIN)

- Request `?status=UNSENT,UNKNOWN`
- Response 200 `{ items: [Email] }`
- Errors 400 VALIDATION_ERROR | 401 UNAUTHENTICATED | 403 FORBIDDEN

## GET /api/emails/:id (ADMIN)

- Request không có body
- Response 200 `{ ...Email, content, attempts: [{ attemptNo, startedAt, endedAt, result, providerRequestId, error }] }`
- Errors 400 VALIDATION_ERROR | 404 NOT_FOUND | 401 UNAUTHENTICATED | 403 FORBIDDEN
