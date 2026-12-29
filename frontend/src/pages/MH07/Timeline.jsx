import { Box, Typography } from '@mui/material';
import { formatDateTime } from '../../utils/datetime.js';

// API không trả tên người thao tác. Vai trò suy ra từ loại thao tác.
const ACTIONS = {
  SUBMIT: ['Gửi hồ sơ', 'Người đăng ký'], APPROVE: ['Duyệt và cấp phòng', 'Cán bộ quản lý phòng'],
  REJECT: ['Từ chối hồ sơ', 'Cán bộ quản lý phòng'], ROOM_CHANGE: ['Đổi phòng', 'Cán bộ quản lý phòng'],
  CANCEL: ['Hủy hồ sơ', 'Người đăng ký'],
};

export function Timeline({ entries }) {
  return (
    <Box component="ol" aria-label="Lịch sử xử lý" sx={{ m: 0, p: 0, listStyle: 'none' }}>
      {entries.map((entry) => {
        const [title, actor] = ACTIONS[entry.action] ?? [entry.action, ''];
        const moved = entry.oldRoom && entry.newRoom && entry.oldRoom.id !== entry.newRoom.id;
        return (
          <Box component="li" key={`${entry.action}-${entry.occurredAt}`} sx={{ borderLeft: 3, borderColor: 'primary.main', pl: 2, pb: 2.5 }}>
            <Typography sx={{ fontWeight: 700 }}>{title}</Typography>
            <Typography variant="body2" color="text.secondary">{formatDateTime(entry.occurredAt)}{actor && ` · ${actor}`}</Typography>
            {moved && <Typography variant="body2">Từ phòng {entry.oldRoom.code} sang phòng {entry.newRoom.code}</Typography>}
            {entry.reason && <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>Lý do: {entry.reason}</Typography>}
          </Box>
        );
      })}
    </Box>
  );
}
