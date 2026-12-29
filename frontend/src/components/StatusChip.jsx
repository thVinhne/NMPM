import { Chip, Stack } from '@mui/material';
import { serverNow } from '../api/client.js';
import { REQUEST_STATUS } from '../utils/labels.js';

const COLORS = { PENDING: 'info', APPROVED: 'success', REJECTED: 'error', CANCELLED: 'default' };

export function StatusChip({ status, endsAt, needsManualHandling }) {
  const ended = endsAt && new Date(endsAt) < serverNow();
  return (
    <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
      <Chip size="small" variant="outlined" color={COLORS[status]} label={REQUEST_STATUS[status]} sx={{ fontWeight: 700 }} />
      {needsManualHandling && <Chip size="small" color="warning" label={status === 'PENDING' ? 'Phòng bị ảnh hưởng' : 'Cần xử lý thủ công'} />}
      {ended && <Chip size="small" label="Đã qua giờ sử dụng" />}
    </Stack>
  );
}
