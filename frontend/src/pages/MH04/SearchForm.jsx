import { useState } from 'react';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import { serverNow } from '../../api/client.js';
import { messageOf } from '../../api/messages.js';
import { Field } from '../../components/Field.jsx';
import { bookableDays, searchErrors, SLOTS, timeOptions } from '../../utils/bookingRules.js';

const DEFAULT_TIMES = { MORNING: ['08:00', '10:00'], AFTERNOON: ['14:00', '16:00'] };

export function defaultSearch() {
  const [from, to] = DEFAULT_TIMES.MORNING;
  return {
    date: bookableDays(serverNow())[0].iso, slot: 'MORNING', from, to, attendeeCount: '',
    campusId: '', buildingId: '', floor: '', quantities: {},
  };
}

const SERVER_FIELDS = { date: 'date', startsAt: 'from', endsAt: 'to' };

/** Lỗi thời gian do máy chủ báo, đặt vào đúng ô: { date: '...' }. Trả null khi là loại lỗi khác. */
export function serverFieldErrors(error) {
  const name = SERVER_FIELDS[error?.details?.field];
  return name ? { [name]: messageOf(error) } : null;
}

function validate(values) {
  const errors = searchErrors(values, serverNow());
  if (values.floor !== '' && !/^-?\d{1,3}$/.test(values.floor)) errors.floor = 'Tầng phải là số nguyên';
  for (const [id, quantity] of Object.entries(values.quantities)) {
    if (!/^\d{0,6}$/.test(quantity)) errors[`equipment-${id}`] = 'Nhập số nguyên từ 0';
  }
  return errors;
}

export function SearchForm({ values, onChange, onSearch, onInvalid, onReset, serverErrors, busy, catalog }) {
  const [errors, setErrors] = useState({});
  const days = bookableDays(serverNow());
  const set = (name) => (value) => {
    onChange({ ...values, [name]: value });
    setErrors((old) => ({ ...old, [name]: undefined }));
  };
  const field = (name) => ({ name, value: values[name], error: errors[name] ?? serverErrors?.[name], onChange: set(name) });

  function changeSlot(slot) {
    const [from, to] = DEFAULT_TIMES[slot];
    onChange({ ...values, slot, from, to });
    setErrors((old) => ({ ...old, from: undefined, to: undefined }));
  }

  function submit(event) {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      event.currentTarget.elements[first]?.focus();
      onInvalid();
    } else onSearch(values);
  }

  const times = timeOptions(values.slot).map((time) => [time, time]);
  const buildings = catalog.buildings.filter(({ campusId }) => !values.campusId || campusId === Number(values.campusId));
  return (
    <Paper component="form" noValidate onSubmit={submit} variant="outlined" sx={{ p: 3 }} aria-label="Tiêu chí tìm phòng">
      <Stack spacing={2}>
        <Typography variant="h6" component="h2">Tiêu chí tìm phòng</Typography>
        <Field label="Ngày sử dụng" type="date" required {...field('date')}
          helperText={`Từ ${days[0].short} đến ${days.at(-1).short}`}
          slotProps={{ htmlInput: { min: days[0].iso, max: days.at(-1).iso } }} />
        <Field label="Buổi" required name="slot" value={values.slot} onChange={changeSlot}
          options={SLOTS.map(({ code, label, periods, from, to }) => [code, `${periods} · ${label} (${from}–${to})`])} />
        <Stack direction="row" spacing={2}>
          <Field label="Giờ bắt đầu" required options={times} {...field('from')} />
          <Field label="Giờ kết thúc" required options={times} {...field('to')} />
        </Stack>
        <Field label="Số người" required {...field('attendeeCount')} slotProps={{ htmlInput: { inputMode: 'numeric' } }} />
        <Typography variant="subtitle2" component="h3">Vị trí (không bắt buộc)</Typography>
        <Field label="Cơ sở" name="campusId" value={values.campusId}
          onChange={(campusId) => onChange({ ...values, campusId, buildingId: '' })}
          options={[['', 'Tất cả cơ sở'], ...catalog.campuses.map(({ id, name }) => [id, name])]} />
        <Stack direction="row" spacing={2}>
          <Field label="Tòa" {...field('buildingId')} options={[['', 'Tất cả tòa'], ...buildings.map(({ id, name }) => [id, name])]} />
          <Field label="Tầng" {...field('floor')} />
        </Stack>
        <Typography variant="subtitle2" component="h3">Thiết bị cần dùng (không bắt buộc)</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
          {catalog.equipment.filter(({ active }) => active).map(({ id, name }) => (
            <Field key={id} name={`equipment-${id}`} label={`Số lượng ${name}`} placeholder="0"
              value={values.quantities[id] ?? ''} error={errors[`equipment-${id}`]}
              onChange={(quantity) => set('quantities')({ ...values.quantities, [id]: quantity })}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { inputMode: 'numeric' } }} />
          ))}
        </Box>
        <Button type="submit" variant="contained" size="large" disabled={busy}>{busy ? 'Đang tìm phòng' : 'Tìm phòng phù hợp'}</Button>
        <Button onClick={() => { setErrors({}); onReset(); }} disabled={busy}>Đặt lại bộ lọc</Button>
      </Stack>
    </Paper>
  );
}
