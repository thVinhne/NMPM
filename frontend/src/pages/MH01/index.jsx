import { Button, Paper, Stack, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { MENU } from '../../auth/menu.js';

export function HomePage() {
  const { user, loading } = useAuth();
  const actions = user ? MENU[user.role] : [{ to: '/login', label: 'Tra cứu và mượn phòng' }];
  return (
    <Stack spacing={3}>
      <div>
        <Typography variant="h4" component="h1">Mượn phòng cho hoạt động</Typography>
        <Typography>Tìm phòng theo ngày giờ, sức chứa và thiết bị.</Typography>
      </div>
      {!loading && (
        <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {actions.map((item) => <Button key={item.to} variant="contained" component={Link} to={item.to}>{item.label}</Button>)}
        </Stack>
      )}
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h6" component="h2">Các bước mượn phòng</Typography>
        <Typography>Tìm phòng → Gửi hồ sơ → Xem kết quả</Typography>
      </Paper>
    </Stack>
  );
}
