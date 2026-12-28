import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Tải dữ liệu khi mở trang và mỗi khi `key` đổi.
 * Khi tải lại bị lỗi, `data` cũ vẫn được giữ để trang báo "đang hiện là bản cũ".
 */
export function useLoad(load, key = '') {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const latest = useRef(load);
  latest.current = load;
  const turn = useRef(0);

  const reload = useCallback(async () => {
    turn.current += 1;
    const mine = turn.current;
    setState((old) => ({ ...old, loading: true }));
    try {
      const data = await latest.current();
      // Bỏ kết quả của lần tải cũ nếu bộ lọc đã đổi trong lúc chờ.
      if (mine === turn.current) setState({ data, error: null, loading: false });
      return data;
    } catch (error) {
      if (mine === turn.current) setState((old) => ({ ...old, error, loading: false }));
      return null;
    }
  }, []);

  useEffect(() => {
    reload();
    return () => { turn.current += 1; };
  }, [reload, key]);

  return { ...state, reload };
}
