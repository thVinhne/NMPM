import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';

describe('loadConfig', () => {
  it('ném lỗi nêu tên biến DATABASE_URL khi thiếu', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it('dùng giá trị mặc định', () => {
    const config = loadConfig({ DATABASE_URL: 'x' });
    expect(config.port).toBe(3000);
    expect(config.sessionCookieName).toBe('sid');
    expect(config.smtp.port).toBe(1025);
  });

  it('đọc giá trị từ env', () => {
    const config = loadConfig({ DATABASE_URL: 'x', PORT: '4000', SMTP_PORT: '2525' });
    expect(config.databaseUrl).toBe('x');
    expect(config.port).toBe(4000);
    expect(config.smtp.port).toBe(2525);
  });
});
