/** Lỗi chung cho mọi lời gọi API. `reason` là mã chi tiết, ví dụ ROOM_BUSY, HOLD_EXPIRED. */
export class ApiError extends Error {
  constructor({ status, code, message, details, correlationId }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.correlationId = correlationId;
    this.reason = details?.reason;
  }
}

let clockOffset = 0;

/** Giờ máy chủ, suy từ header Date của phản hồi gần nhất. Dùng cho đếm ngược và các mốc 7–14 ngày, 24 giờ. */
export function serverNow() {
  return new Date(Date.now() + clockOffset);
}

let onUnauthenticated = () => {};

/** AuthContext đăng ký hàm này để đưa người dùng về trang đăng nhập khi phiên hết hiệu lực. */
export function setUnauthenticatedHandler(handler) {
  onUnauthenticated = handler;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function apiFetch(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      signal,
      credentials: 'include',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (cause) {
    if (cause.name === 'AbortError') throw cause;
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Mất kết nối. Vui lòng thử lại.' });
  }

  const serverDate = Date.parse(response.headers.get('date'));
  if (serverDate) clockOffset = serverDate - Date.now();

  if (response.status === 204) return null;
  const data = await readJson(response);
  if (response.ok) return data;

  // Vite proxy hoặc máy chủ trung gian có thể trả lỗi không phải JSON khi backend chưa chạy.
  const error = data?.error ?? { code: 'UNAVAILABLE', message: 'Máy chủ chưa phản hồi. Vui lòng thử lại.' };
  if (response.status === 401) onUnauthenticated();
  throw new ApiError({ status: response.status, ...error });
}

/** Tạo chuỗi truy vấn, bỏ qua giá trị rỗng: withQuery('/api/requests', { code: '', status: 'PENDING' }) */
export function withQuery(path, params) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value != null));
  return query.size ? `${path}?${query}` : path;
}
