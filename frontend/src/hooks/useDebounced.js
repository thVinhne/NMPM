import { useEffect, useState } from 'react';

/** Chờ người dùng ngừng gõ rồi mới trả giá trị mới, tránh gọi API sau mỗi phím. */
export function useDebounced(value, delay = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
