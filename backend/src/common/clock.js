export function createClock() {
  return { now: () => new Date() };
}
