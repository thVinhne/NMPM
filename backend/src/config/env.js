export function loadConfig(env) {
  if (!env.DATABASE_URL) {
    throw new Error('Thiếu biến môi trường bắt buộc: DATABASE_URL');
  }
  return {
    databaseUrl: env.DATABASE_URL,
    port: Number(env.PORT ?? 3000),
    sessionCookieName: env.SESSION_COOKIE_NAME ?? 'sid',
    sessionTtlHours: Number(env.SESSION_TTL_HOURS ?? 24),
    smtp: {
      host: env.SMTP_HOST ?? 'localhost',
      port: Number(env.SMTP_PORT ?? 1025),
      from: env.SMTP_FROM ?? 'no-reply@roombooking.local',
    },
    adminEmail: env.ADMIN_EMAIL,
    adminPassword: env.ADMIN_PASSWORD,
  };
}
