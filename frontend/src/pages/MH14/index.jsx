import { useState } from 'react';
import { Alert, Button, Checkbox, Chip, FormControlLabel, Paper, Stack, Typography } from '@mui/material';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch, withQuery } from '../../api/client.js';
import { DataTable } from '../../components/DataTable.jsx';
import { LoadState } from '../../components/LoadState.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { InfoList } from '../../components/RequestInfo.jsx';
import { formatDateTime } from '../../utils/datetime.js';
import { contentRows, EMAIL_KINDS, EMAIL_STATUS } from '../../utils/emails.js';

const ERRORS = { SEND_FAILED: 'Dịch vụ email báo lỗi', DELIVERY_UNKNOWN: 'Hết thời gian chờ phản hồi', LEASE_EXPIRED: 'Lần gửi bị gián đoạn' };
const errorText = (code) => (code ? ERRORS[code] ?? code : '—');
const RESULTS = { SENDING: 'Đang gửi', ACCEPTED: 'Đã tiếp nhận', ERROR: 'Lỗi', UNKNOWN: 'Không rõ kết quả' };

function EmailDetail({ id, onClose }) {
  const state = useLoad(() => apiFetch(`/api/emails/${id}`), id);
  const email = state.data;
  return (
    <Paper component="section" variant="outlined" sx={{ p: 3, mt: 3 }} aria-label="Chi tiết email">
      <LoadState {...state}>
        {email && (
          <Stack spacing={2}>
            <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="h6" component="h2">Chi tiết các lần gửi · {email.requestCode}</Typography>
              <Button onClick={onClose}>Đóng</Button>
            </Stack>
            {email.attempts.length
              ? (
                <DataTable label="Các lần gửi" columns={['Lần', 'Thời điểm', 'Kết quả', 'Lỗi', 'Mã yêu cầu của dịch vụ email']}
                  rows={email.attempts.map((attempt) => ({
                    key: attempt.attemptNo,
                    cells: [attempt.attemptNo, formatDateTime(attempt.startedAt), RESULTS[attempt.result] ?? attempt.result, errorText(attempt.error), attempt.providerRequestId || '—'],
                  }))} />
              )
              : <Typography>Chưa có lần gửi nào.</Typography>}
            <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>Nội dung cần báo cho {email.recipient}</Typography>
            <InfoList rows={contentRows(email)} />
            <div><Button variant="outlined" component={Link} to={`/requests/${email.requestId}?mode=readonly&email=${id}`}>Xem hồ sơ</Button></div>
          </Stack>
        )}
      </LoadState>
    </Paper>
  );
}

export function EmailsPage() {
  const [statuses, setStatuses] = useState(['UNSENT', 'UNKNOWN']);
  // Email đang mở nằm trên địa chỉ để quay về từ MH07 vẫn thấy đúng email đó.
  const [params, setParams] = useSearchParams();
  const openId = /^[1-9]\d*$/.test(params.get('id') ?? '') ? params.get('id') : null;
  const open = (id) => setParams(id ? { id: String(id) } : {});
  const url = withQuery('/api/emails', { status: statuses.join(',') });
  const state = useLoad(() => (statuses.length ? apiFetch(url) : { items: [] }), url);
  const items = state.data?.items ?? [];
  const toggle = (status) => setStatuses(statuses.includes(status) ? statuses.filter((item) => item !== status) : [...statuses, status]);

  return (
    <>
      <PageHeader title="Theo dõi email" subtitle="Xem email chưa gửi được để liên hệ người nhận khi cần.">
        <Button variant="outlined" onClick={state.reload} disabled={state.loading}>Tải lại danh sách</Button>
      </PageHeader>
      <Alert severity="info" sx={{ mb: 2 }}>Trang chỉ hiển thị, không gửi lại email.</Alert>
      <Stack direction="row" role="group" aria-label="Trạng thái" sx={{ flexWrap: 'wrap', mb: 2 }}>
        {Object.entries(EMAIL_STATUS).map(([status, label]) => (
          <FormControlLabel key={status} label={label} control={<Checkbox checked={statuses.includes(status)} onChange={() => toggle(status)} />} />
        ))}
      </Stack>
      <LoadState {...state}>
        {items.length > 0
          ? (
            <DataTable label="Danh sách email" columns={['Mã hồ sơ', 'Loại thông báo', 'Người nhận', 'Trạng thái', 'Tạo lúc', 'Số lần thử', 'Lỗi gần nhất', 'Thao tác']}
              rows={items.map((email) => ({
                key: email.id,
                cells: [
                  <strong key="code">{email.requestCode}</strong>, EMAIL_KINDS[email.kind] ?? email.kind, email.recipient,
                  <Chip key="status" size="small" variant="outlined" label={EMAIL_STATUS[email.status]} />,
                  formatDateTime(email.createdAt), email.attemptCount, errorText(email.lastError),
                  <Button key="open" onClick={() => open(email.id)} aria-label={`Xem các lần gửi ${email.requestCode}`}>Xem</Button>,
                ],
              }))} />
          )
          : <Alert severity="success" icon={false}>Không có email nào ở trạng thái đang chọn.</Alert>}
      </LoadState>
      {openId && <EmailDetail key={openId} id={openId} onClose={() => open(null)} />}
    </>
  );
}
