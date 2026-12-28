import { useState } from 'react';
import { Alert, Breadcrumbs, Button, Paper, Stack, Tab, Tabs, Typography } from '@mui/material';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { apiFetch, serverNow } from '../../api/client.js';
import { requestMessageOf } from '../../api/messages.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { LoadState } from '../../components/LoadState.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { ImpactAlerts, RequestInfo } from '../../components/RequestInfo.jsx';
import { StatusChip } from '../../components/StatusChip.jsx';
import { useCatalog } from '../../hooks/useCatalog.js';
import { useLoad } from '../../hooks/useLoad.js';
import { CancelDialog } from './CancelDialog.jsx';
import { EmailOnlyRequest } from './EmailOnlyRequest.jsx';
import { Timeline } from './Timeline.jsx';

const ONE_DAY = 24 * 60 * 60 * 1000;

function roomSentence({ status, endsAt, currentRoom }) {
  const { code } = currentRoom;
  if (new Date(endsAt) < serverNow()) return `Đã qua giờ sử dụng. Thông tin phòng ${code} chỉ để tra cứu.`;
  if (status === 'PENDING') return `${code} đang được giữ cho hồ sơ.`;
  if (status === 'APPROVED') return `${code} đã được cấp cho hồ sơ.`;
  return `Phòng ${code} không còn được giữ. Thông tin phòng chỉ để tra cứu.`;
}

export function RequestDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const state = useLoad(() => apiFetch(`/api/requests/${id}`), id);
  const catalog = useCatalog();
  const [tab, setTab] = useState('info');
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState(null);
  const request = state.data;

  const now = serverNow();
  const readOnly = params.get('mode') === 'readonly' || user.role !== 'APPLICANT';
  const open = request && ['PENDING', 'APPROVED'].includes(request.status) && new Date(request.endsAt) > now;
  const tooLate = open && request.status === 'APPROVED' && new Date(request.startsAt) - now < ONE_DAY;

  function reload() {
    setNotice(null);
    state.reload();
  }

  function onFailed(error) {
    setCancelling(false);
    const stale = error.code === 'STALE_VERSION';
    setNotice({
      severity: 'error',
      text: requestMessageOf(error),
      reload: stale || error.reason === 'REQUEST_NOT_CANCELLABLE',
    });
  }

  // PA03: quản trị viên xem MH07 từ MH14 rồi quay về MH14.
  const backToEmails = <Button component={Link} to={`/admin/emails${params.get('email') ? `?id=${params.get('email')}` : ''}`}>Quay về Theo dõi email</Button>;
  if (user.role === 'ADMIN' && !request && state.error?.status === 403) {
    return <EmailOnlyRequest id={Number(id)} back={backToEmails} />;
  }

  return (
    <LoadState {...state}>
      {request && (
        <>
          {!readOnly && (
            <Breadcrumbs sx={{ mb: 1, '& a': { color: 'primary.main' } }}><Link to="/requests">Hồ sơ của tôi</Link><Typography>{request.code}</Typography></Breadcrumbs>
          )}
          {user.role === 'ADMIN' && backToEmails}
          <PageHeader title={request.activityName} subtitle={request.code}><StatusChip {...request} /></PageHeader>
          <Stack spacing={2}>
            {notice && (
              <Alert severity={notice.severity} action={notice.reload && <Button color="inherit" onClick={reload}>Tải lại</Button>}>{notice.text}</Alert>
            )}
            <ImpactAlerts impacts={request.impacts} />
            <Paper variant="outlined">
              <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}>
                <Tab value="info" label="Thông tin hồ sơ" />
                <Tab value="history" label="Lịch sử xử lý" />
              </Tabs>
              <Stack spacing={3} sx={{ p: 3 }}>
                {tab === 'info'
                  ? <><Alert severity="info" icon={false}>{roomSentence(request)}</Alert><RequestInfo request={request} catalog={catalog} /></>
                  : <Timeline entries={request.timeline} />}
              </Stack>
            </Paper>
            {!readOnly && tooLate && (
              <Alert severity="info">Còn dưới 24 giờ trước giờ bắt đầu nên không thể tự hủy hồ sơ đã duyệt. Vui lòng liên hệ cán bộ quản lý phòng.</Alert>
            )}
            {/* Vẫn để nút khi còn dưới 24 giờ: giờ máy chủ mới là căn cứ, máy chủ từ chối và trang báo lý do (TC-16). */}
            {!readOnly && open && (
              <div><Button color="error" variant="outlined" onClick={() => setCancelling(true)}>Hủy hồ sơ</Button></div>
            )}
          </Stack>
          {cancelling && (
            <CancelDialog request={request} onClose={() => setCancelling(false)} onFailed={onFailed}
              onDone={() => { setCancelling(false); setNotice({ severity: 'success', text: `Đã hủy hồ sơ ${request.code}.` }); state.reload(); }} />
          )}
        </>
      )}
    </LoadState>
  );
}
