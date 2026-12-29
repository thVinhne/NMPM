import { useState } from 'react';
import { Alert, AppBar, Box, Button, Container, Toolbar, Typography } from '@mui/material';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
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
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppBar position="static" sx={{ bgcolor: 'primary.dark' }}>
        <Container>
          <Toolbar disableGutters sx={{ flexWrap: 'wrap', gap: 1, py: 1 }}>
            <Typography variant="h6" component="p" sx={{ flexGrow: 1, fontWeight: 700 }}>Hệ thống mượn phòng</Typography>
            <Box component="nav" aria-label="Điều hướng chính">
              {items.map((item) => <Button key={item.to} color="inherit" component={NavLink} to={item.to} end
                sx={{ borderRadius: 0, borderBottom: '3px solid transparent', '&.active': { borderBottomColor: 'currentColor' } }}>{item.label}</Button>)}
            </Box>
            {user && <Button color="inherit" variant="outlined" onClick={handleLogout}>Đăng xuất</Button>}
          </Toolbar>
        </Container>
      </AppBar>
      <Container component="main" sx={{ py: { xs: 4, md: 6 }, flexGrow: 1 }}>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Outlet />
      </Container>
      <Box component="footer" sx={{ borderTop: 1, borderColor: 'divider', bgcolor: 'background.paper', py: 2 }}>
        <Container>
          <Typography variant="body2" color="text.secondary">Hệ thống mượn phòng · Cơ sở Linh Trung, Trường Đại học Khoa học tự nhiên</Typography>
        </Container>
      </Box>
    </Box>
  );
}
