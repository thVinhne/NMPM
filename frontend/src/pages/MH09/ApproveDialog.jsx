import { Typography } from '@mui/material';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { formatRange } from '../../utils/datetime.js';
import { roomTitle } from '../../utils/labels.js';

export function ApproveDialog({ request, room, ...dialog }) {
  return (
    <ConfirmDialog title={`Duyệt hồ sơ ${request.code}?`} confirmLabel="Xác nhận duyệt" {...dialog}>
      <Typography>Phòng sẽ cấp: <strong>{roomTitle(room)}</strong></Typography>
      <Typography>Thời gian sử dụng: {formatRange(request.startsAt, request.endsAt)}</Typography>
      {room.id !== request.currentRoom.id && <Typography>Phòng người đăng ký đã chọn: {roomTitle(request.currentRoom)}</Typography>}
    </ConfirmDialog>
  );
}
