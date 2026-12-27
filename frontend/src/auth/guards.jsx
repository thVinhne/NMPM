import { Box, CircularProgress } from '@mui/material';
import { Navigate } from 'react-router-dom';
import { ErrorPage } from '../pages/MH13/index.jsx';
import { useAuth } from './AuthContext.jsx';

/** Chỉ là lớp điều hướng. Máy chủ vẫn kiểm tra quyền ở mọi API. */
export function RequireRole({ roles, children }) {
  const { user, loading, error } = useAuth();
  if (loading) {
    return <Box sx={{ display: 'grid', placeItems: 'center', py: 8 }}><CircularProgress aria-label="Đang tải" /></Box>;
  }
  if (error) return <ErrorPage code={503} />;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <ErrorPage code={403} />;
  return children;
}
