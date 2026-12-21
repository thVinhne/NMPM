# Xác thực

Email bỏ khoảng trắng hai đầu và chuyển chữ thường. Trường thường dài 1–100 ký tự. Mật khẩu từ 8 ký tự, có chữ hoa, số và ký tự đặc biệt, tối đa 72 byte UTF-8 theo giới hạn bcrypt. Lỗi nhập liệu trả `details.fields: [{ path, message }]`. Đăng nhập đặt cookie `sid` HttpOnly, SameSite=Lax, Secure ở production. Gửi kèm cookie ở các yêu cầu tiếp theo.

Dấu `?` chỉ trường tùy chọn. Lỗi có dạng `{ error: { code, message, details?, correlationId } }`. Thời điểm theo ISO 8601 UTC.

## POST /api/auth/register (Khách)

- Request `{ fullName, email, phone, unitName, password }`
- Response 201 `{ id, email, fullName, role: 'APPLICANT' }`
- Errors 400 VALIDATION_ERROR | 409 CONFLICT

## POST /api/auth/login (Khách)

- Request `{ email, password }`
- Response 200 `{ id, fullName, role }`
- Errors 400 VALIDATION_ERROR | 401 UNAUTHENTICATED | 403 FORBIDDEN (`details.reason = ACCOUNT_LOCKED`)

## POST /api/auth/logout (Đã đăng nhập)

- Request không có body
- Response 204 không có body
- Errors 401 UNAUTHENTICATED

## GET /api/auth/me (Đã đăng nhập)

- Request không có body
- Response 200 `{ id, email, fullName, phone, defaultUnitName, role }`
- Errors 401 UNAUTHENTICATED
