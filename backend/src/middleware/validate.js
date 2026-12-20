import { AppError, ErrorCodes } from '../common/errors.js';

/** Đổi lỗi Zod thành danh sách trường lỗi { path, message }. */
export function zodFields(zodError) {
  return zodError.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

/** Kiểm tra req[source] bằng schema Zod; hợp lệ thì thay bằng dữ liệu đã parse. */
export function validate(schema, source) {
  return (req, res, next) => {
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
