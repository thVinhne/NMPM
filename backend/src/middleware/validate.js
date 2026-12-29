import { AppError, ErrorCodes } from '../common/errors.js';

/** Đổi lỗi Zod thành danh sách trường lỗi { path, message }. */
export function zodFields(zodError) {
  return zodError.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

// PostgreSQL không lưu được ký tự NUL: chặn ở đầu vào thay vì để thành lỗi 500.
function nulPath(value, path = []) {
  if (typeof value === 'string') return value.includes('\0') ? path.join('.') : null;
  if (value === null || typeof value !== 'object') return null;
  for (const [key, child] of Object.entries(value)) {
    const found = nulPath(child, [...path, key]);
    if (found !== null) return found;
  }
  return null;
}

/** Kiểm tra req[source] bằng schema Zod; hợp lệ thì thay bằng dữ liệu đã parse. */
export function validate(schema, source) {
  return (req, res, next) => {
    const bad = nulPath(req[source]);
    if (bad !== null) {
      return next(new AppError(ErrorCodes.VALIDATION_ERROR, 400, 'Dữ liệu không hợp lệ', {
        fields: [{ path: bad, message: 'Không được chứa ký tự NUL' }],
      }));
    }
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return next(
        new AppError(ErrorCodes.VALIDATION_ERROR, 400, 'Dữ liệu không hợp lệ', {
          fields: zodFields(result.error),
        }),
      );
    }
    req[source] = result.data;
    return next();
  };
}
