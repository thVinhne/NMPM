import { useState } from 'react';
import { Alert, Button, Paper, Stack, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import { apiFetch, serverNow } from '../../api/client.js';
import { requestMessageOf } from '../../api/messages.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { ErrorAlert } from '../../components/ErrorAlert.jsx';
import { Field } from '../../components/Field.jsx';
import { StatusChip } from '../../components/StatusChip.jsx';
import { useAction } from '../../hooks/useAction.js';
import { useLoad } from '../../hooks/useLoad.js';
import { formatRange } from '../../utils/datetime.js';
import { equipmentText, roomTitle } from '../../utils/labels.js';
import { ConflictPanel } from '../MH09/ConflictPanel.jsx';

function ChangeRoom({ impact, equipment, onChanged }) {
  // Danh sách ảnh hưởng không có version và nhu cầu mượn nên đọc thêm chi tiết hồ sơ.
  const state = useLoad(() => apiFetch(`/api/staff/requests/${impact.requestId}`), impact.requestId);
  const { busy, run } = useAction();
  const [picked, setPicked] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState('');
  const request = state.data;
  if (!request) return state.error ? <ErrorAlert error={state.error} onReload={state.reload} /> : <Typography>Đang tải hồ sơ…</Typography>;
  const room = picked ?? request.currentRoom;
  const moved = room.id !== request.currentRoom.id;

  function openConfirm() {
    const length = reason.trim().length;
    const problem = !length ? 'Nhập lý do đổi phòng' : length > 500 ? `Tối đa 500 ký tự (đang có ${length})` : '';
    setReasonError(problem);
    if (!problem) setConfirming(true);
  }

  function changeRoom() {
    return run(async () => {
      try {
        const body = { newRoomId: room.id, reason: reason.trim(), version: request.version };
        await apiFetch(`/api/impacts/${request.id}/change-room`, { method: 'POST', body });
        onChanged(`Đã đổi hồ sơ ${request.code} từ phòng ${request.currentRoom.code} sang ${room.code}. Hồ sơ vẫn Đã duyệt.`);
      } catch (error) {
        setConfirming(false);
        setPicked(null);
        setFailure(requestMessageOf(error));
        await state.reload();
      }
    });
  }

  return (
    <Stack spacing={2} sx={{ borderTop: 1, borderColor: 'divider', pt: 2 }}>
      <Typography variant="body2">{request.attendeeCount} người · {equipmentText(request.equipment, equipment)}</Typography>
      <Typography variant="body2">Phòng cũ: <strong>{roomTitle(request.currentRoom)}</strong></Typography>
      {failure && <Alert severity="error">{failure}</Alert>}
      <ConflictPanel request={request} room={room} onRoomChange={(next) => { setPicked(next); setFailure(''); }} onResult={setOutcome} />
      {(!moved || outcome === 'UNDETERMINED') && (
        <Alert severity="info" icon={false}>
          Chọn phòng thay thế còn trống để đổi. Nếu chưa có, hồ sơ giữ nhãn “Cần xử lý thủ công”: kiểm tra lại sau, chờ khôi phục phòng,
          hoặc liên hệ {request.applicant.fullName} ({request.applicant.phone}).
        </Alert>
      )}
      {moved && outcome === 'NO_CONFLICT' && (
        <>
          <Field label="Lý do đổi phòng" required value={reason} onChange={setReason} error={reasonError} />
          <div><Button variant="contained" onClick={openConfirm}>Xác nhận đổi phòng</Button></div>
        </>
      )}
      {confirming && (
        <ConfirmDialog title={`Đổi phòng cho ${request.code}?`} confirmLabel="Lưu đổi phòng" busy={busy} onConfirm={changeRoom} onClose={() => setConfirming(false)}>
          <Typography>Phòng cũ: {roomTitle(request.currentRoom)}</Typography>
          <Typography>Phòng mới: <strong>{roomTitle(room)}</strong></Typography>
          <Typography>Thời gian đã duyệt: {formatRange(request.startsAt, request.endsAt)}</Typography>
          <Typography>Lý do: {reason.trim()}</Typography>
        </ConfirmDialog>
      )}
    </Stack>
  );
}

export function AffectedRequestCard({ impact, equipment, onChanged }) {
  const [open, setOpen] = useState(false);
  const approved = impact.requestStatus === 'APPROVED';
  // Máy chủ từ chối đổi phòng cho hồ sơ đã kết thúc.
  const ended = new Date(impact.endsAt) <= serverNow();
  return (
    <Paper component="article" variant="outlined" sx={{ p: 2 }} aria-label={`Hồ sơ ${impact.requestCode}`}>
      <Stack spacing={1.5}>
        <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography sx={{ fontWeight: 700 }}>{impact.requestCode}</Typography>
          <StatusChip status={impact.requestStatus} endsAt={impact.endsAt} needsManualHandling />
        </Stack>
        <Typography>{formatRange(impact.startsAt, impact.endsAt)} · Phòng {impact.room.code}</Typography>
        <Typography variant="body2" color="text.secondary">Nguyên nhân: {impact.summary}</Typography>
        {!approved && <div><Button component={Link} to={`/staff/requests/${impact.requestId}`}>Mở hồ sơ để xét duyệt</Button></div>}
        {approved && ended && <Typography variant="body2" color="text.secondary">Đã qua giờ sử dụng nên không đổi phòng được.</Typography>}
        {approved && !ended && !open && <div><Button variant="outlined" onClick={() => setOpen(true)}>Đổi phòng</Button></div>}
        {approved && !ended && open && <ChangeRoom impact={impact} equipment={equipment} onChanged={onChanged} />}
      </Stack>
    </Paper>
  );
}
