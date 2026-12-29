import { useCallback, useRef, useState } from 'react';

/** Chạy một thao tác ghi: chặn bấm lặp, giữ lỗi để hiện cạnh nút. Trả undefined khi thao tác lỗi hoặc bị chặn. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const inFlight = useRef(false);

  const run = useCallback(async (action) => {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      return await action();
    } catch (cause) {
      setError(cause);
      return undefined;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, []);

  return { busy, error, setError, run };
}
