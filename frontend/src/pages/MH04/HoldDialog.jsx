import { Alert, Typography } from '@mui/material';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { formatRange } from '../../utils/datetime.js';
import { roomTitle } from '../../utils/labels.js';

export function HoldDialog({ room, criteria, currentHold, ...dialog }) {
  return (
    <ConfirmDialog title={`Giữ phòng ${room.code}?`} confirmLabel="Xác nhận giữ phòng" {...dialog}>
      <Typography sx={{ fontWeight: 700 }}>{roomTitle(room)}</Typography>
      <Typography>{formatRange(criteria.startsAt, criteria.endsAt)} · {criteria.attendeeCount} người</Typography>
      {currentHold
        ? <Alert severity="info">{currentHold.room.id === room.id ? 'Chỗ đang giữ được cập nhật theo tiêu chí này.' : `Chỗ đang giữ ở phòng ${currentHold.room.code} sẽ chuyển sang phòng này.`} Hạn giữ không đổi.</Alert>
        : <Typography color="text.secondary">Phòng được giữ trong thời gian ngắn để bạn điền và gửi hồ sơ.</Typography>}
    </ConfirmDialog>
  );
}
