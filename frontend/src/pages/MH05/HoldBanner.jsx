import { Alert, Button } from '@mui/material';
import { formatRange, formatTime } from '../../utils/datetime.js';

function countdown(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export function HoldBanner({ hold, now, expired, lost, onChooseRoom }) {
  if (expired) {
    return (
      <Alert severity="error" sx={{ mb: 3 }} action={<Button color="inherit" onClick={onChooseRoom}>Chọn lại phòng</Button>}>
        {lost ? 'Chỗ giữ phòng không còn dùng được.' : 'Đã hết thời gian giữ phòng.'} Chọn lại phòng để tiếp tục.
      </Alert>
    );
  }
  return (
    <Alert severity="warning" role="note" sx={{ mb: 3 }}>
      <strong>Đang giữ phòng {hold.room.code} · {formatRange(hold.startsAt, hold.endsAt)}</strong>
      {' · Còn '}<strong role="timer">{countdown(new Date(hold.holdExpiresAt) - now)}</strong>
      {` (đến ${formatTime(hold.holdExpiresAt)}) · Mã giữ chỗ ${hold.id}`}
    </Alert>
  );
}
