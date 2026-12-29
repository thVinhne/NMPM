import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';

const BookingDraftContext = createContext(null);
const EMPTY = { search: null, hold: null, form: null, operation: null };
const storageKey = (userId) => `booking-draft-${userId}`;

// sessionStorage có thể bị trình duyệt chặn; khi đó bản nháp chỉ mất lúc tải lại trang.
function read(userId) {
  try {
    return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(storageKey(userId))) };
  } catch {
    return EMPTY;
  }
}
function write(userId, draft) {
  try {
    sessionStorage.setItem(storageKey(userId), JSON.stringify(draft));
  } catch { /* bỏ qua */ }
}

/** Bản nháp dùng chung giữa MH04 và MH05: tiêu chí tìm, chỗ đang giữ và nội dung hồ sơ đã nhập. */
export function useBookingDraft() {
  return useContext(BookingDraftContext);
}

function DraftOfUser({ userId, children }) {
  const [draft, setDraft] = useState(() => read(userId));
  useEffect(() => write(userId, draft), [userId, draft]);

  const update = useCallback((changes) => setDraft((old) => ({ ...old, ...changes })), []);
  const clear = useCallback(() => setDraft(EMPTY), []);
  const value = useMemo(() => ({ draft, update, clear }), [draft, update, clear]);
  return <BookingDraftContext value={value}>{children}</BookingDraftContext>;
}

/** Mỗi tài khoản có bản nháp riêng, đổi tài khoản thì không thấy bản nháp của người khác. */
export function BookingDraftProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id ?? 'guest';
  return <DraftOfUser key={userId} userId={userId}>{children}</DraftOfUser>;
}
