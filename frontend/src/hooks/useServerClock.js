import { useEffect, useState } from 'react';
import { serverNow } from '../api/client.js';

/** Giờ máy chủ, cập nhật mỗi giây. */
export function useServerClock() {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
