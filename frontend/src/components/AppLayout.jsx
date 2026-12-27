import { useState } from 'react';
import { Alert, AppBar, Box, Button, Container, Toolbar, Typography } from '@mui/material';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { MENU } from '../auth/menu.js';

export function AppLayout() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');

  async function handleLogout() {
    setError('');
    try {
      await logout();
      navigate('/');
    } catch (cause) {
      setError(cause.message);
    }
  }

  const guest = [{ to: '/login', label: 'Đăng nhập' }, { to: '/register', label: 'Đăng ký' }];
  const items = [{ to: '/', label: 'Trang chủ' }, ...(user ? MENU[user.role] : loading ? [] : guest)];
  return (
    <>
      <AppBar position="static" sx={{ bgcolor: 'primary.dark' }}>
        <Toolbar sx={{ flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="h6" component="p" sx={{ flexGrow: 1, fontWeight: 700 }}>Hệ thống mượn phòng</Typography>
          <Box component="nav" aria-label="Điều hướng chính">
            {items.map((item) => <Button key={item.to} color="inherit" component={Link} to={item.to}>{item.label}</Button>)}
          </Box>
          {user && <Button color="inherit" variant="outlined" onClick={handleLogout}>Đăng xuất</Button>}
        </Toolbar>
      </AppBar>
      <Container component="main" sx={{ py: 4 }}>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Outlet />
      </Container>
    </>
  );
}
