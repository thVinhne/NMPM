import { Alert, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { equipmentText, placeText, roomTitle } from '../../utils/labels.js';

const EMPTY_REASONS = {
  NONE_ACTIVE: 'Không có phòng đang hoạt động ở vị trí này. Chọn vị trí khác.',
  NO_CAPACITY: 'Không có phòng đủ sức chứa. Giảm số người hoặc chọn vị trí khác.',
  NO_EQUIPMENT: 'Không có phòng đủ thiết bị đã chọn. Giảm số lượng hoặc bỏ bớt thiết bị.',
  ALL_BUSY: 'Các phòng phù hợp đều đã có lịch. Chọn ngày hoặc giờ khác.',
};

export function RoomList({ rooms, emptyReason, buildings, busy, onSelect, onRetry }) {
  if (!rooms.length) {
    return <Alert severity="info">{EMPTY_REASONS[emptyReason] ?? 'Không có phòng phù hợp. Sửa bộ lọc rồi tìm lại.'}</Alert>;
  }
  return (
    <Stack component="ul" spacing={1.5} sx={{ p: 0, m: 0, listStyle: 'none' }} aria-label="Danh sách phòng">
      {rooms.map((room) => {
        const unknown = room.availability === 'UNDETERMINED';
        return (
          <Paper key={room.id} component="li" variant="outlined" aria-label={`Phòng ${room.code}`}
            sx={{ p: 2, display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
            <div style={{ flex: '1 1 220px' }}>
              <Typography sx={{ fontWeight: 700 }}>{roomTitle(room)}</Typography>
              <Typography variant="body2" color="text.secondary">{placeText(room, buildings)}</Typography>
              <Typography variant="body2" color="text.secondary">
                {room.equipment.length ? equipmentText(room.equipment) : 'Không có thiết bị'}
              </Typography>
            </div>
            <Typography sx={{ minWidth: 80 }}>{room.capacity} người</Typography>
            {unknown && <Chip color="warning" label="Chưa xác định" />}
            {unknown && <Button onClick={onRetry} disabled={busy}>Thử lại</Button>}
            <Button variant="outlined" disabled={unknown || busy} onClick={() => onSelect(room)}>Chọn phòng</Button>
          </Paper>
        );
      })}
    </Stack>
  );
}
