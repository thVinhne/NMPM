import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch, setUnauthenticatedHandler } from '../api/client.js';

const AuthContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUser(await apiFetch('/api/auth/me'));
    } catch (cause) {
      setUser(null);
      // 401 nghĩa là khách chưa đăng nhập, không phải sự cố.
      if (cause.status !== 401) setError(cause);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // API bất kỳ trả 401 (hết phiên, tài khoản vừa bị khóa): bỏ user, guard sẽ mở trang đăng nhập.
    setUnauthenticatedHandler(() => setUser(null));
    refresh();
    return () => setUnauthenticatedHandler(() => {});
  }, [refresh]);

  const login = useCallback(async (email, password) => {
    await apiFetch('/api/auth/login', { method: 'POST', body: { email, password } });
    // Phản hồi đăng nhập không có defaultUnitName nên đọc lại hồ sơ đầy đủ.
    setUser(await apiFetch('/api/auth/me'));
    setError(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch (cause) {
      if (cause.status !== 401) throw cause;
    }
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, error, refresh, login, logout }),
    [user, loading, error, refresh, login, logout],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}
