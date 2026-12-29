import { useEffect, useState } from 'react';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { apiFetch, withQuery } from '../../api/client.js';
import { messageOf } from '../../api/messages.js';
import { Field } from '../../components/Field.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { formatRange } from '../../utils/datetime.js';
import { CONFLICT_KINDS, roomTitle } from '../../utils/labels.js';

const option = (room) => [room.id, `${roomTitle(room)} · ${room.capacity} người`];

/** Kiểm tra lịch của một phòng và chọn phòng thay thế. Dùng ở MH09 (xét duyệt) và MH10 (đổi phòng). */
export function ConflictPanel({ request, room, onRoomChange, onResult }) {
  const check = useLoad(
    async () => ({
      ...await apiFetch(`/api/staff/requests/${request.id}/conflict-check`, { method: 'POST', body: { roomId: room.id } }),
      roomId: room.id,
    }),
    `${request.id}-${request.version}-${room.id}`,
  );
  const [picking, setPicking] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const allRooms = useLoad(() => (picking ? apiFetch(withQuery('/api/rooms', { status: 'ACTIVE' })) : null), String(picking));

  // Chỉ nhận kết quả của đúng phòng đang chọn, không dùng kết quả của phòng trước.
  const fresh = !check.loading && !check.error && check.data?.roomId === room.id ? check.data : null;
  const outcome = fresh?.result ?? null;
  useEffect(() => { onResult(outcome); }, [outcome, onResult]);
  // Phòng hiện tại luôn đứng riêng đầu danh sách, không lặp lại trong phần gợi ý.
  const currentId = request.currentRoom.id;
  useEffect(() => {
    if (fresh?.suggestions.length) setSuggestions(fresh.suggestions.filter(({ id }) => id !== currentId));
  }, [fresh, currentId]);

  const others = (allRooms.data?.items ?? []).filter(({ id, capacity }) => capacity >= request.attendeeCount
    && id !== request.currentRoom.id && !suggestions.some((item) => item.id === id));
  const choices = [request.currentRoom, ...suggestions, ...others];
  const showPicker = picking || suggestions.length > 0 || room.id !== request.currentRoom.id;

  return (
    <Stack spacing={2}>
      <Typography>Đang kiểm tra: <strong>{roomTitle(room)}</strong></Typography>
      {check.loading && <Alert severity="info">Đang kiểm tra lịch…</Alert>}
      {!check.loading && check.error && (
        <Alert severity="warning">{check.error.status === 403 ? 'Phòng này nằm ngoài phạm vi được giao. Chọn phòng khác.' : `Chưa xác định. ${messageOf(check.error)}`}</Alert>
      )}
      {outcome === 'NO_CONFLICT' && <Alert severity="success">Không xung đột</Alert>}
      {outcome === 'UNDETERMINED' && <Alert severity="warning">Chưa xác định. Lịch của phòng trong ngày này chưa được xác nhận đầy đủ.</Alert>}
      {outcome === 'CONFLICT' && (
        <Alert severity="error">
          Có xung đột
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {fresh.conflicts.map(({ kind, startsAt, endsAt }) => (
              <li key={`${kind}-${startsAt}-${endsAt}`}>Trùng {CONFLICT_KINDS[kind]}: {formatRange(startsAt, endsAt)}</li>
            ))}
          </ul>
          {!fresh.conflicts.length && <Typography variant="body2">Phòng không còn đáp ứng sức chứa, thiết bị hoặc đã ngừng sử dụng.</Typography>}
          {!fresh.suggestions.length && 'Chưa tìm thấy phòng thay thế phù hợp.'}
        </Alert>
      )}
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
        <Button variant="outlined" onClick={check.reload} disabled={check.loading}>Kiểm tra lại lịch</Button>
        {!picking && <Button onClick={() => setPicking(true)}>Tìm phòng thay thế</Button>}
      </Stack>
      {showPicker && (
        <Field label="Phòng sẽ cấp" value={room.id}
          onChange={(id) => onRoomChange(choices.find((item) => item.id === Number(id)))}
          helperText={suggestions.length ? 'Phòng gợi ý còn trống đứng đầu danh sách.' : 'Lịch được kiểm tra ngay khi chọn phòng.'}
          options={[
            [request.currentRoom.id, `${roomTitle(request.currentRoom)} (phòng hiện tại)`],
            ...suggestions.map((item) => { const [id, label] = option(item); return [id, `${label} · gợi ý`]; }),
            ...others.map(option),
          ]} />
      )}
      {allRooms.error && <Alert severity="error">{messageOf(allRooms.error)}</Alert>}
    </Stack>
  );
}
