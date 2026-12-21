import { expect, it } from 'vitest';
import { formatRequestCode } from '../../src/modules/requests/request-code.js';

it.each([
  [2026, 12, 1, 'HS-2026-12-00001'],
  [2026, 1, 23, 'HS-2026-01-00023'],
  [2026, 12, '100000', 'HS-2026-12-100000'],
])('formatRequestCode(%i, %i, %s)', (year, month, sequence, expected) => {
  expect(formatRequestCode(year, month, sequence)).toBe(expected);
});
