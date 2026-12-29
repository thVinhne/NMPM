import { useState } from 'react';
import { Box, Button, Chip, Stack, Typography } from '@mui/material';
import { apiFetch, serverNow, withQuery } from '../../api/client.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { DataTable } from '../../components/DataTable.jsx';
import { Field } from '../../components/Field.jsx';
import { FilterBar } from '../../components/FilterBar.jsx';
import { LoadState } from '../../components/LoadState.jsx';
import { useAction } from '../../hooks/useAction.js';
import { useDebounced } from '../../hooks/useDebounced.js';
import { useLoad } from '../../hooks/useLoad.js';
import { ErrorAlert } from '../../components/ErrorAlert.jsx';
import { placeText } from '../../utils/labels.js';
import { ImpactConfirmDialog } from './ImpactConfirmDialog.jsx';
import { SavedNotice } from './SavedNotice.jsx';
import { eventIdsOf, useImpactSave } from './useImpactSave.js';

const STATUS = { ACTIVE: 'Đang hoạt động', OUT_OF_SERVICE: 'Ngừng sử dụng' };
const NEW_ROOM = { buildingId: '', code: '', name: '', floor: '', capacity: '', status: 'ACTIVE', outOfServiceReason: '', equipment: [] };

function toForm(room) {
  return {
    ...room, buildingId: String(room.buildingId), floor: String(room.floor), capacity: String(room.capacity),
    outOfServiceReason: room.outOfServiceReason ?? '',
    quantities: Object.fromEntries(room.equipment.map(({ equipmentId, quantity }) => [equipmentId, String(quantity)])),
  };
}

function validate(form) {
  const errors = {};
  for (const [name, label] of [['code', 'mã phòng'], ['name', 'tên phòng'], ...(form.status === 'OUT_OF_SERVICE' ? [['outOfServiceReason', 'lý do ngừng sử dụng']] : [])]) {
    const length = form[name].trim().length;
    if (!length) errors[name] = `Nhập ${label}`;
    else if (length > 100) errors[name] = 'Tối đa 100 ký tự';
  }
  if (!form.buildingId) errors.buildingId = 'Chọn tòa';
  if (!/^-?\d{1,3}$/.test(form.floor.trim())) errors.floor = 'Nhập số tầng là số nguyên';
  if (!/^[1-9]\d{0,8}$/.test(form.capacity.trim())) errors.capacity = 'Nhập sức chứa lớn hơn 0';
  for (const [id, quantity] of Object.entries(form.quantities)) if (!/^\d{0,6}$/.test(quantity)) errors[`equipment-${id}`] = 'Nhập số nguyên từ 0';
  return errors;
}

/** Phần của thay đổi có thể ảnh hưởng hồ sơ: ngừng dùng phòng, giảm sức chứa hoặc giảm thiết bị. */
function previewOf(before, body) {
  if (!before.id) return null;
  const preview = { kind: 'ROOM', roomId: before.id, startsAt: serverNow().toISOString(), endsAt: null };
  if (body.status === 'OUT_OF_SERVICE' && before.status !== 'OUT_OF_SERVICE') return preview;
  const unsuitableFor = {};
  if (body.capacity < before.capacity) unsuitableFor.capacity = body.capacity;
  const reduced = before.equipment
    .map(({ equipmentId, quantity }) => ({
      equipmentId, before: quantity, quantity: body.equipment.find((item) => item.equipmentId === equipmentId)?.quantity ?? 0,
    }))
    .filter((item) => item.quantity < item.before)
    .map(({ equipmentId, quantity }) => ({ equipmentId, quantity }));
  if (reduced.length) unsuitableFor.equipment = reduced;
  return Object.keys(unsuitableFor).length ? { ...preview, unsuitableFor } : null;
}

function RoomDialog({ room, catalog, onSaved, onClose }) {
  const [form, setForm] = useState(() => toForm(room));
  const [errors, setErrors] = useState({});
  const impact = useImpactSave(onSaved);
  const duplicate = impact.error?.status === 409 && impact.error.code === 'CONFLICT' && !impact.error.reason;
  const field = (name) => ({
    value: form[name], error: errors[name], required: true,
    onChange: (value) => { setForm({ ...form, [name]: value }); impact.setError(null); },
  });

  function submit() {
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    const body = {
      buildingId: Number(form.buildingId), code: form.code.trim(), name: form.name.trim(), floor: Number(form.floor),
      capacity: Number(form.capacity), status: form.status,
      outOfServiceReason: form.status === 'OUT_OF_SERVICE' ? form.outOfServiceReason.trim() : null,
      equipment: Object.entries(form.quantities).filter(([, quantity]) => Number(quantity) > 0)
        .map(([id, quantity]) => ({ equipmentId: Number(id), quantity: Number(quantity) })),
    };
    impact.save({
      title: `${body.code} · từ bây giờ trở đi`,
      preview: previewOf(room, body),
      send: (confirmedImpact) => (room.id
        ? apiFetch(`/api/rooms/${room.id}`, { method: 'PATCH', body: { ...body, version: room.version, confirmedImpact } })
        : apiFetch('/api/rooms', { method: 'POST', body })),
    });
  }

  const shown = catalog.equipment.filter(({ id, active }) => active || form.quantities[id]);
  if (impact.dialog) return <ImpactConfirmDialog {...impact.dialog} />;
  return (
    <ConfirmDialog title={room.id ? `Sửa phòng ${room.code}` : 'Thêm phòng'} confirmLabel="Lưu phòng" busy={impact.busy}
      error={duplicate ? null : impact.error} onConfirm={submit} onClose={onClose}>
      <Stack direction="row" spacing={2}>
        <Field label="Mã phòng" {...field('code')} error={errors.code || (duplicate && 'Mã phòng đã được dùng')} />
        <Field label="Tên phòng" {...field('name')} />
      </Stack>
      <Field label="Tòa" {...field('buildingId')} options={[['', 'Chọn tòa'], ...catalog.buildings.map(({ id, name }) => [id, name])]} />
      <Stack direction="row" spacing={2}>
        <Field label="Tầng" {...field('floor')} />
        <Field label="Sức chứa" {...field('capacity')} />
      </Stack>
      <Typography variant="subtitle2" component="h3">Số lượng thiết bị</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
        {shown.map(({ id, name }) => (
          <Field key={id} label={name} placeholder="0" value={form.quantities[id] ?? ''} error={errors[`equipment-${id}`]}
            slotProps={{ inputLabel: { shrink: true } }}
            onChange={(quantity) => setForm({ ...form, quantities: { ...form.quantities, [id]: quantity } })} />
        ))}
      </Box>
      <Field label="Tình trạng" {...field('status')} options={Object.entries(STATUS)} />
      {form.status === 'OUT_OF_SERVICE' && <Field label="Lý do ngừng sử dụng" {...field('outOfServiceReason')} />}
    </ConfirmDialog>
  );
}

export function RoomsTab({ catalog }) {
  const [filters, setFilters] = useState({ query: '', buildingId: '', status: '' });
  const url = useDebounced(withQuery('/api/rooms', { ...filters, query: filters.query.trim() }));
  const state = useLoad(() => apiFetch(url), url);
  const opening = useAction();
  const [editing, setEditing] = useState(null);
  const [saved, setSaved] = useState(null);
  const set = (name) => (value) => setFilters({ ...filters, [name]: value });
  const items = state.data?.items ?? [];

  return (
    <Stack spacing={2}>
      {saved && <SavedNotice text={`Đã lưu phòng ${saved.code}.`} eventIds={eventIdsOf(saved)} onClose={() => setSaved(null)} />}
      <FilterBar>
        <Field size="small" label="Tìm phòng" placeholder="Mã hoặc tên phòng" value={filters.query} onChange={set('query')} />
        <Field size="small" label="Vị trí" value={filters.buildingId} onChange={set('buildingId')}
          options={[['', 'Tất cả tòa'], ...catalog.buildings.map(({ id, name }) => [id, name])]} />
        <Field size="small" label="Tình trạng" value={filters.status} onChange={set('status')} options={[['', 'Tất cả'], ...Object.entries(STATUS)]} />
        <Button variant="contained" onClick={() => setEditing(NEW_ROOM)}>Thêm phòng</Button>
      </FilterBar>
      <ErrorAlert error={opening.error} />
      <LoadState {...state}>
        <DataTable label="Danh sách phòng" columns={['Phòng / Vị trí', 'Sức chứa', 'Tình trạng', 'Thao tác']}
          rows={items.map((room) => ({
            key: room.id,
            cells: [
              <><strong>{room.code}</strong> · {room.name}<Typography variant="body2" color="text.secondary">{placeText(room, catalog.buildings)}</Typography></>,
              `${room.capacity} người`,
              <><Chip size="small" color={room.status === 'ACTIVE' ? 'success' : 'default'} variant="outlined" label={STATUS[room.status]} />
                {room.outOfServiceReason && <Typography variant="body2" color="text.secondary">{room.outOfServiceReason}</Typography>}</>,
              <Button key="edit" aria-label={`Sửa ${room.code}`} disabled={opening.busy}
                onClick={() => opening.run(async () => setEditing(await apiFetch(`/api/rooms/${room.id}`)))}>Sửa</Button>,
            ],
          }))} />
        {!items.length && <Typography sx={{ mt: 2 }}>Không có phòng khớp bộ lọc.</Typography>}
      </LoadState>
      {editing && (
        <RoomDialog room={editing} catalog={catalog} onClose={() => setEditing(null)}
          onSaved={(room) => { setEditing(null); setSaved(room); state.reload(); }} />
      )}
    </Stack>
  );
}
