import { useState } from 'react';
import { Alert, Stack } from '@mui/material';
import { apiFetch } from '../../api/client.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { ErrorAlert } from '../../components/ErrorAlert.jsx';
import { Field } from '../../components/Field.jsx';
import { useAction } from '../../hooks/useAction.js';
import { useLoad } from '../../hooks/useLoad.js';
import { fromLocalInput } from '../../utils/datetime.js';
import { roomTitle } from '../../utils/labels.js';

export function IncidentForm({ eventId, roomId = '', onCreated, onClose }) {
  const rooms = useLoad(() => apiFetch('/api/rooms'));
  const [form, setForm] = useState({ roomId: String(roomId), startsAt: '', endsAt: '', description: '' });
  const [errors, setErrors] = useState({});
  const { busy, error, run } = useAction();
  // API không cho biết trước cán bộ được giao phòng nào, nên lỗi quyền hiện cạnh ô Phòng.
  const outOfScope = error?.status === 403;
  const field = (name) => ({ value: form[name], error: errors[name], required: true, onChange: (value) => setForm({ ...form, [name]: value }) });

  function submit() {
    const description = form.description.trim();
    const found = {};
    if (!form.roomId) found.roomId = 'Chọn phòng gặp sự cố';
    if (!form.startsAt) found.startsAt = 'Nhập thời điểm bắt đầu';
    if (!form.endsAt) found.endsAt = 'Nhập thời điểm kết thúc';
    else if (form.startsAt && form.endsAt <= form.startsAt) found.endsAt = 'Thời điểm kết thúc phải sau thời điểm bắt đầu';
    if (!description) found.description = 'Nhập lý do';
    else if (description.length > 500) found.description = `Tối đa 500 ký tự (đang có ${description.length})`;
    setErrors(found);
    if (Object.keys(found).length) return;
    run(async () => {
      const body = {
        roomId: Number(form.roomId), startsAt: fromLocalInput(form.startsAt), endsAt: fromLocalInput(form.endsAt), description,
        ...(eventId && { eventId: Number(eventId) }),
      };
      onCreated(await apiFetch('/api/incidents', { method: 'POST', body }));
    });
  }

  return (
    <ConfirmDialog title="Ghi nhận sự cố" confirmLabel="Xác nhận ghi nhận" busy={busy} error={outOfScope ? null : error} onConfirm={submit} onClose={onClose}>
      {eventId && <Alert severity="info">Sự cố sẽ được gắn với sự kiện số {eventId}. Muốn ghi sự cố riêng, quay lại và chọn “Xem tất cả”.</Alert>}
      <ErrorAlert error={rooms.error} onReload={rooms.reload} />
      <Field label="Phòng" {...field('roomId')}
        error={errors.roomId || (outOfScope && 'Phòng này nằm ngoài phạm vi được giao hoặc không thuộc sự kiện đang mở')}
        options={[['', 'Chọn phòng'], ...(rooms.data?.items ?? []).map((room) => [room.id, roomTitle(room)])]} />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <Field label="Bắt đầu" type="datetime-local" {...field('startsAt')} />
        <Field label="Kết thúc" type="datetime-local" {...field('endsAt')} />
      </Stack>
      <Field label="Lý do" multiline minRows={2} {...field('description')} />
    </ConfirmDialog>
  );
}
