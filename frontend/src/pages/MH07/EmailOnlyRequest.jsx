import { Alert, Box, Paper, Stack, Typography } from '@mui/material';
import { apiFetch, withQuery } from '../../api/client.js';
import { LoadState } from '../../components/LoadState.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { InfoList } from '../../components/RequestInfo.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { formatDateTime } from '../../utils/datetime.js';
import { contentRows, EMAIL_KINDS, EMAIL_STATUS } from '../../utils/emails.js';

/**
 * Bản xem thay thế cho quản trị viên khi máy chủ chưa cho đọc GET /api/requests/:id.
 * Chỉ dùng dữ liệu thật trong các email của hồ sơ. Khi máy chủ mở quyền, MH07 tự hiện bản đầy đủ và trang này không còn được gọi.
 */
export function EmailOnlyRequest({ id, back }) {
  const state = useLoad(async () => {
    const { items } = await apiFetch(withQuery('/api/emails', { status: Object.keys(EMAIL_STATUS).join(',') }));
    const mine = items.filter(({ requestId }) => requestId === id);
    return Promise.all(mine.map((email) => apiFetch(`/api/emails/${email.id}`)));
  }, id);
  const emails = state.data ?? [];
  const [latest] = emails; // Máy chủ xếp email mới nhất đứng đầu.

  return (
    <LoadState {...state}>
      {back}
      <PageHeader title={latest?.content.activityName ?? 'Chi tiết hồ sơ'} subtitle={latest?.requestCode} />
      <Stack spacing={2}>
        <Alert severity="info">
          Máy chủ chưa cho quản trị viên đọc toàn bộ hồ sơ. Thông tin dưới đây lấy từ các email của hồ sơ, chỉ để xem.
        </Alert>
        {latest
          ? (
            <>
              <Paper component="section" variant="outlined" sx={{ p: 3 }}>
                <Typography variant="h6" component="h2" gutterBottom>Thông tin gần nhất</Typography>
                <InfoList rows={[...contentRows(latest), ['Người nhận email', latest.recipient]]} />
              </Paper>
              <Paper component="section" variant="outlined" sx={{ p: 3 }}>
                <Typography variant="h6" component="h2" gutterBottom>Các thông báo đã phát sinh</Typography>
                <Box component="ol" aria-label="Các thông báo" sx={{ m: 0, p: 0, listStyle: 'none' }}>
                  {emails.map((email) => (
                    <Box component="li" key={email.id} sx={{ borderLeft: 3, borderColor: 'primary.main', pl: 2, pb: 2 }}>
                      <Typography sx={{ fontWeight: 700 }}>{EMAIL_KINDS[email.kind] ?? email.kind}</Typography>
                      <Typography variant="body2" color="text.secondary">{formatDateTime(email.createdAt)} · Email: {EMAIL_STATUS[email.status]}</Typography>
                    </Box>
                  ))}
                </Box>
              </Paper>
            </>
          )
          : <Alert severity="warning">Hồ sơ này chưa có email nào nên chưa có thông tin để hiện.</Alert>}
      </Stack>
    </LoadState>
  );
}
