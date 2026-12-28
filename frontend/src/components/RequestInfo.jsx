import { Alert, Box, Typography } from '@mui/material';
import { formatDateTime, formatRange } from '../utils/datetime.js';
import { equipmentText, placeText, REJECT_REASONS, roomTitle } from '../utils/labels.js';

export function InfoList({ rows }) {
  return (
    <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '170px 1fr' }, columnGap: 2, rowGap: { xs: 0.5, sm: 1.5 } }}>
      {rows.map(([label, value]) => (
        <Box key={label} sx={{ display: 'contents' }}>
          <Typography component="dt" color="text.secondary">{label}</Typography>
          <Typography component="dd" sx={{ m: 0, mb: { xs: 1, sm: 0 }, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{value}</Typography>
        </Box>
      ))}
    </Box>
  );
}

/** Thông tin hồ sơ, dùng cho cả MH07 và MH09. */
export function RequestInfo({ request, catalog }) {
  const room = `${roomTitle(request.currentRoom)} (${placeText(request.currentRoom, catalog.buildings)})`;
  return (
    <InfoList rows={[
      ['Thời gian sử dụng', formatRange(request.startsAt, request.endsAt)],
      ['Phòng', room],
      ...(request.initialRoom.id === request.currentRoom.id ? [] : [['Phòng đăng ký ban đầu', roomTitle(request.initialRoom)]]),
      ['Số người', `${request.attendeeCount} người`],
      ['Thiết bị', equipmentText(request.equipment, catalog.equipment)],
      ['Đơn vị', request.unitName || 'Chưa ghi'],
      ['Mục đích', request.purpose],
      ['Gửi lúc', formatDateTime(request.submittedAt)],
      ...(request.rejectReason
        ? [['Lý do từ chối', `${REJECT_REASONS[request.rejectReasonType] ?? ''}: ${request.rejectReason}`]] : []),
    ]} />
  );
}

export function ImpactAlerts({ impacts }) {
  return impacts.filter(({ status }) => status === 'MONITORING').map((impact) => (
    <Alert key={`${impact.eventId}-${impact.room.id}`} severity="warning">
      <strong>Phòng {impact.room.code} đang bị ảnh hưởng.</strong> {impact.summary} (ghi nhận {formatDateTime(impact.recordedAt)})
    </Alert>
  ));
}
