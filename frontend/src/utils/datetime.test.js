import { expect, it } from 'vitest';
import { formatDateTime, toIsoFromLocal } from './datetime.js';

it('hiển thị theo giờ Việt Nam', () => {
  expect(formatDateTime('2026-12-14T01:00:00.000Z')).toBe('14/12/2026 08:00');
  expect(formatDateTime('2026-12-13T17:00:00.000Z')).toBe('14/12/2026 00:00');
});

it('đổi ngày giờ Việt Nam sang UTC', () => {
  expect(toIsoFromLocal('2026-12-14', '08:00')).toBe('2026-12-14T01:00:00.000Z');
});
