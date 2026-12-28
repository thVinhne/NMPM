import { useState } from 'react';
import { Stack } from '@mui/material';
import { apiFetch } from '../../api/client.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { Field } from '../../components/Field.jsx';
import { formatRange, fromLocalInput, toLocalInput } from '../../utils/datetime.js';
import { roomTitle } from '../../utils/labels.js';
import { BusyList } from './BusyList.jsx';
import { ImpactConfirmDialog } from './ImpactConfirmDialog.jsx';
import { eventIdsOf, useImpactSave } from './useImpactSave.js';

const TYPES = { MAINTENANCE: 'Bảo trì', OTHER: 'Lý do khác' };

function BlockEditor({ item, rooms, noun, onSaved, onClose }) {
  const isNew = !item.id;
  const [form, setForm] = useState({
    roomId: String(item.roomId ?? ''), blockType: item.blockType ?? 'MAINTENANCE', reason: item.reason ?? '',
    startsAt: isNew ? '' : toLocalInput(item.startsAt), endsAt: isNew ? '' : toLocalInput(item.endsAt),
  });
  const [errors, setErrors] = useState({});
  const impact = useImpactSave((saved) => onSaved(`Đã lưu ${noun}.`, eventIdsOf(saved)));
  const field = (name) => ({ value: form[name], error: errors[name], required: true, onChange: (value) => setForm({ ...form, [name]: value }) });

  function submit() {
    const reason = form.reason.trim();
    const found = {};
    if (!form.roomId) found.roomId = 'Chọn phòng';
    if (!reason) found.reason = 'Nhập lý do chặn phòng';
    else if (reason.length > 100) found.reason = 'Tối đa 100 ký tự';
    if (!form.startsAt) found.startsAt = 'Nhập thời điểm bắt đầu';
    if (!form.endsAt) found.endsAt = 'Nhập thời điểm kết thúc';
    else if (form.endsAt <= form.startsAt) found.endsAt = 'Thời điểm kết thúc phải sau thời điểm bắt đầu';
    setErrors(found);
    if (Object.keys(found).length) return;
    const range = { startsAt: fromLocalInput(form.startsAt), endsAt: fromLocalInput(form.endsAt) };
    const roomId = Number(form.roomId);
    const body = { blockType: form.blockType, reason, ...range };
    impact.save({
      title: `${rooms.find(({ id }) => id === roomId)?.code ?? ''} · ${formatRange(range.startsAt, range.endsAt)}`,
      preview: { kind: 'BLOCK', roomId, ...range, ...(!isNew && { id: item.id }) },
      send: (confirmedImpact) => (isNew
        ? apiFetch('/api/room-blocks', { method: 'POST', body: { ...body, roomId, confirmedImpact } })
        : apiFetch(`/api/room-blocks/${item.id}`, { method: 'PATCH', body: { ...body, version: item.version, confirmedImpact } })),
    });
  }

  if (impact.dialog) return <ImpactConfirmDialog {...impact.dialog} />;
  return (
    <ConfirmDialog title={`${isNew ? 'Thêm' : 'Sửa'} ${noun}`} confirmLabel={`Lưu ${noun}`} busy={impact.busy} error={impact.error} onConfirm={submit} onClose={onClose}>
      <Field label="Phòng" {...field('roomId')} disabled={!isNew} options={[['', 'Chọn phòng'], ...rooms.map((room) => [room.id, roomTitle(room)])]} />
      <Field label="Loại" {...field('blockType')} options={Object.entries(TYPES)} />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <Field label="Bắt đầu" type="datetime-local" {...field('startsAt')} />
        <Field label="Kết thúc" type="datetime-local" {...field('endsAt')} />
      </Stack>
      <Field label="Lý do" {...field('reason')} />
    </ConfirmDialog>
  );
}

export function BlocksTab({ rooms }) {
  return (
    <BusyList rooms={rooms} path="/api/room-blocks" noun="khoảng chặn" withdrawLabel="Bỏ chặn"
      describe={({ blockType, reason }) => `${TYPES[blockType] ?? 'Sự cố'}: ${reason}`}
      // Khoảng chặn do sự cố thuộc MH10, quản trị viên chỉ xem.
      locked={({ blockType, incidentId }) => blockType === 'INCIDENT' || Boolean(incidentId)} Editor={BlockEditor} />
  );
}
