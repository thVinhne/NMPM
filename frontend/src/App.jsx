import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext.jsx';
import { RequireRole } from './auth/guards.jsx';
import { AppLayout } from './components/AppLayout.jsx';
import { HomePage } from './pages/MH01/index.jsx';
import { LoginPage } from './pages/MH02/index.jsx';
import { RegisterPage } from './pages/MH03/index.jsx';
import { SearchPage } from './pages/MH04/index.jsx';
import { RequestFormPage } from './pages/MH05/index.jsx';
import { MyRequestsPage } from './pages/MH06/index.jsx';
import { RequestDetailPage } from './pages/MH07/index.jsx';
import { StaffQueuePage } from './pages/MH08/index.jsx';
import { ReviewPage } from './pages/MH09/index.jsx';
import { IncidentsPage } from './pages/MH10/index.jsx';
import { RoomAdminPage } from './pages/MH11/index.jsx';
import { AccountsPage } from './pages/MH12/index.jsx';
import { ErrorPage } from './pages/MH13/index.jsx';
import { EmailsPage } from './pages/MH14/index.jsx';
import { BookingDraftProvider } from './state/bookingDraft.jsx';

const PROTECTED = [
  ['/search', ['APPLICANT'], <SearchPage />],
  ['/request/new', ['APPLICANT'], <RequestFormPage />],
  ['/requests', ['APPLICANT'], <MyRequestsPage />],
  ['/requests/:id', ['APPLICANT', 'ADMIN'], <RequestDetailPage />],
  ['/staff/requests', ['STAFF'], <StaffQueuePage />],
  ['/staff/requests/:id', ['STAFF'], <ReviewPage />],
  ['/staff/incidents', ['STAFF'], <IncidentsPage />],
  ['/admin/rooms', ['ADMIN'], <RoomAdminPage />],
  ['/admin/accounts', ['ADMIN'], <AccountsPage />],
  ['/admin/emails', ['ADMIN'], <EmailsPage />],
];

export function App() {
  return (
    <AuthProvider>
      <BookingDraftProvider>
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
      </BookingDraftProvider>
    </AuthProvider>
  );
}
