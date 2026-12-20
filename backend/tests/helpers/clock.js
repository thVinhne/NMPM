/** Đồng hồ giả cho test: now() trả thời điểm hiện tại của đồng hồ, set/advance để dịch chuyển. */
export function makeClock(iso) {
  let current = new Date(iso);
  return {
    now: () => new Date(current),
    set(value) {
      current = new Date(value);
    },
    advance(ms) {
      current = new Date(current.getTime() + ms);
    },
  };
}

/** Khởi chạy mọi tác vụ cùng lúc, trả kết quả theo từng tác vụ (fulfilled/rejected). */
export function runConcurrently(tasks) {
  return Promise.allSettled(tasks.map((task) => task()));
}
