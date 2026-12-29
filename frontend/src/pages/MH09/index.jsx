import { useState } from 'react';
import { Alert, Box, Breadcrumbs, Button, Paper, Stack, Typography } from '@mui/material';
import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../../api/client.js';
import { requestMessageOf } from '../../api/messages.js';
import { LoadState } from '../../components/LoadState.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { ImpactAlerts, InfoList, RequestInfo } from '../../components/RequestInfo.jsx';
import { StatusChip } from '../../components/StatusChip.jsx';
import { useAction } from '../../hooks/useAction.js';
import { useCatalog } from '../../hooks/useCatalog.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useServerClock } from '../../hooks/useServerClock.js';
import { Timeline } from '../MH07/Timeline.jsx';
import { ApproveDialog } from './ApproveDialog.jsx';
import { ConflictPanel } from './ConflictPanel.jsx';
import { RejectDialog } from './RejectDialog.jsx';

export function ReviewPage() {
  const { id } = useParams();
  const state = useLoad(() => apiFetch(`/api/staff/requests/${id}`), id);
  const catalog = useCatalog();
  const now = useServerClock();
  const { busy, run } = useAction();
  const [picked, setPicked] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState(null);

  const request = state.data;
  const room = picked ?? request?.currentRoom;
  const started = request && new Date(request.startsAt) <= now;

  function decide(action, body, success) {
    return run(async () => {
      try {
        await apiFetch(`/api/staff/requests/${id}/${action}`, { method: 'POST', body: { ...body, version: request.version } });
        setNotice({ severity: 'success', text: success });
      } catch (error) {
        // Hồ sơ hoặc lịch vừa đổi: báo lý do rồi hiện lại thông tin mới nhất.
        setNotice({ severity: 'error', text: `${requestMessageOf(error)}${error.status === 409 ? ' Trang đã tải lại thông tin mới nhất.' : ''}` });
      }
      setDialog(null);
      setPicked(null);
      await state.reload();
    });
  }

  return (
    <LoadState {...state}>
      {request && (
        <>
          <Breadcrumbs sx={{ mb: 1, '& a': { color: 'primary.main' } }}><Link to="/staff/requests">Hồ sơ cần xử lý</Link><Typography>{request.code}</Typography></Breadcrumbs>
          <PageHeader title={request.activityName} subtitle={request.code}><StatusChip {...request} /></PageHeader>
          <Stack spacing={2} sx={{ mb: 3 }}>
            {notice && <Alert severity={notice.severity}>{notice.text}</Alert>}
            <ImpactAlerts impacts={request.impacts} />
          </Stack>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '3fr 2fr' }, gap: 3, alignItems: 'start' }}>
            <Stack spacing={3}>
              <Paper component="section" variant="outlined" sx={{ p: 3 }}>
                <Typography variant="h6" component="h2" gutterBottom>Thông tin hồ sơ</Typography>
                <RequestInfo request={request} catalog={catalog} />
              </Paper>
              <Paper component="section" variant="outlined" sx={{ p: 3 }}>
                <Typography variant="h6" component="h2" gutterBottom>Người đăng ký</Typography>
                <InfoList rows={[['Họ tên', request.applicant.fullName], ['Email', request.applicant.email], ['Số điện thoại', request.applicant.phone]]} />
              </Paper>
              <Paper component="section" variant="outlined" sx={{ p: 3 }}>
                <Typography variant="h6" component="h2" gutterBottom>Lịch sử xử lý</Typography>
                <Timeline entries={request.timeline} />
              </Paper>
            </Stack>
            <Paper component="section" variant="outlined" sx={{ p: 3 }} aria-labelledby="assign-title">
              <Typography id="assign-title" variant="h6" component="h2" gutterBottom>Kiểm tra và phân phòng</Typography>
              {request.status === 'PENDING'
                ? (
                  <Stack spacing={2}>
                    <ConflictPanel request={request} room={room} onRoomChange={setPicked} onResult={setOutcome} />
                    {started && <Alert severity="warning">Đã tới giờ bắt đầu nên không thể duyệt. Có thể từ chối kèm lý do.</Alert>}
                    <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', borderTop: 1, borderColor: 'divider', pt: 2 }}>
                      <Button variant="outlined" color="error" disabled={busy} onClick={() => setDialog('reject')}>Từ chối hồ sơ</Button>
                      <Button variant="contained" disabled={busy || started || outcome !== 'NO_CONFLICT'} onClick={() => setDialog('approve')}>Duyệt và cấp phòng</Button>
                    </Stack>
                  </Stack>
                )
                : <Alert severity="info" icon={false}>Hồ sơ đã có kết quả nên không còn thao tác xét duyệt.</Alert>}
            </Paper>
          </Box>
          {dialog === 'approve' && (
            <ApproveDialog request={request} room={room} busy={busy} onClose={() => setDialog(null)}
              onConfirm={() => decide('approve', { roomId: room.id }, `Đã duyệt hồ sơ và cấp phòng ${room.code}.`)} />
          )}
          {dialog === 'reject' && (
            <RejectDialog request={request} busy={busy} onClose={() => setDialog(null)}
              onReject={(body) => decide('reject', body, 'Đã từ chối hồ sơ.')} />
          )}
        </>
      )}
    </LoadState>
  );
}
