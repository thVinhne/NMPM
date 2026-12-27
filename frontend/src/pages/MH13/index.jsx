import { Button, Paper, Typography } from '@mui/material';
import { Link } from 'react-router-dom';

const CONTENT = {
  403: ['Không thể truy cập trang này', 'Tài khoản này chưa có quyền mở trang. Liên hệ quản trị viên nếu cần được cấp quyền.'],
  404: ['Không tìm thấy trang', 'Địa chỉ có thể sai hoặc liên kết đã đổi. Kiểm tra địa chỉ hoặc về trang chính.'],
  503: ['Hệ thống đang bảo trì', 'Các chức năng tạm dừng. Giờ mở lại sẽ được cập nhật. Vui lòng thử tải lại sau.'],
};

export function ErrorPage({ code }) {
  const [title, text] = CONTENT[code];
  return (
    <Paper variant="outlined" sx={{ p: 4, maxWidth: 520, mx: 'auto' }}>
      <Typography color="primary" sx={{ fontWeight: 700 }}>{code}</Typography>
      <Typography variant="h5" component="h1" gutterBottom>{title}</Typography>
      <Typography sx={{ mb: 3 }}>{text}</Typography>
      {code === 503
        ? <Button variant="contained" onClick={() => window.location.reload()}>Thử tải lại</Button>
        : <Button variant="contained" component={Link} to="/">Về trang chính</Button>}
    </Paper>
  );
}
