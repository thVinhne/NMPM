import { Typography } from '@mui/material';
import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext.jsx';
import { RequireRole } from './auth/guards.jsx';
import { AppLayout } from './components/AppLayout.jsx';
import { HomePage } from './pages/MH01/index.jsx';
import { LoginPage } from './pages/MH02/index.jsx';
import { RegisterPage } from './pages/MH03/index.jsx';
import { ErrorPage } from './pages/MH13/index.jsx';

const Placeholder = ({ name }) => <Typography component="h1" variant="h5">{name} (chưa làm)</Typography>;

const PROTECTED = [
  ['/search', ['APPLICANT'], <Placeholder name="MH04 Tra cứu và chọn phòng" />],
  ['/request/new', ['APPLICANT'], <Placeholder name="MH05 Lập và gửi hồ sơ" />],
  ['/requests', ['APPLICANT'], <Placeholder name="MH06 Hồ sơ của tôi" />],
  ['/requests/:id', ['APPLICANT', 'ADMIN'], <Placeholder name="MH07 Chi tiết hồ sơ" />],
  ['/staff/requests', ['STAFF'], <Placeholder name="MH08 Hồ sơ cần xử lý" />],
  ['/staff/requests/:id', ['STAFF'], <Placeholder name="MH09 Xét duyệt hồ sơ" />],
  ['/staff/incidents', ['STAFF'], <Placeholder name="MH10 Sự cố phòng" />],
  ['/admin/rooms', ['ADMIN'], <Placeholder name="MH11 Phòng và lịch bận" />],
  ['/admin/accounts', ['ADMIN'], <Placeholder name="MH12 Quản lý tài khoản" />],
  ['/admin/emails', ['ADMIN'], <Placeholder name="MH14 Theo dõi email" />],
];

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          {PROTECTED.map(([path, roles, page]) => (
            <Route key={path} path={path} element={<RequireRole roles={roles}>{page}</RequireRole>} />
          ))}
          <Route path="*" element={<ErrorPage code={404} />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
