import { useState } from 'react';
import { Stack, Typography } from '@mui/material';
import { apiFetch } from '../../api/client.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { Field } from '../../components/Field.jsx';
import { formatRange, toIsoFromLocal, toLocalInput } from '../../utils/datetime.js';
import { roomTitle } from '../../utils/labels.js';
import { PERIODS, SHIFTS } from '../../utils/periods.js';
import { BusyList } from './BusyList.jsx';
import { ImpactConfirmDialog } from './ImpactConfirmDialog.jsx';
import { eventIdsOf, useImpactSave } from './useImpactSave.js';

const MODES = [['TIME', 'Giờ cụ thể'], ['THEORY', 'Tiết lý thuyết'], ['PRACTICE', 'Ca thực hành']];
const periodOptions = PERIODS.map(([from, to], index) => [index + 1, `Tiết ${index + 1} (${from}–${to})`]);

function initialForm({ id, roomId, content, startsAt, endsAt }) {
  const [date, from] = id ? toLocalInput(startsAt).split('T') : ['', '07:30'];
  return {
    roomId: String(roomId ?? ''), content: content ?? '', mode: 'TIME', date, from, to: id ? toLocalInput(endsAt).split('T')[1] : '09:10',
    fromPeriod: '1', toPeriod: '2', shift: 'MORNING_1', repeatWeeks: '1',
  };
}

function timesOf({ mode, from, to, fromPeriod, toPeriod, shift }) {
  if (mode === 'THEORY') return [PERIODS[fromPeriod - 1][0], PERIODS[toPeriod - 1][1]];
  if (mode === 'PRACTICE') return SHIFTS.find(([code]) => code === shift).slice(2);
  return [from, to];
}

function validate(form, isNew) {
  const errors = {};
  const length = form.content.trim().length;
  if (!form.roomId) errors.roomId = 'Chọn phòng';
  if (!length) errors.content = 'Nhập nội dung';
  else if (length > 100) errors.content = 'Tối đa 100 ký tự';
  if (!form.date) errors.date = 'Chọn ngày';
  if (form.mode === 'TIME') {
    if (!form.from) errors.from = 'Nhập giờ bắt đầu';
    if (!form.to) errors.to = 'Nhập giờ kết thúc';
    else if (form.to <= form.from) errors.to = 'Giờ kết thúc phải sau giờ bắt đầu';
  }
  if (form.mode === 'THEORY' && Number(form.toPeriod) < Number(form.fromPeriod)) errors.toPeriod = 'Tiết cuối phải từ tiết đầu trở đi';
  if (isNew && !(/^[1-9]\d{0,2}$/.test(form.repeatWeeks) && Number(form.repeatWeeks) <= 520)) errors.repeatWeeks = 'Nhập số tuần từ 1 đến 520';
  return errors;
}

function ScheduleEditor({ item, rooms, noun, kind, onSaved, onClose }) {
  const isNew = !item.id;
  const [form, setForm] = useState(() => initialForm(item));
  const [errors, setErrors] = useState({});
  const impact = useImpactSave((saved) => onSaved(
    isNew ? `Đã thêm ${saved.items.length} buổi ${noun}.` : `Đã lưu ${noun}.`, eventIdsOf(saved),
  ));
  const field = (name) => ({ value: form[name], error: errors[name], required: true, onChange: (value) => setForm({ ...form, [name]: value }) });

  function submit() {
    const found = validate(form, isNew);
    setErrors(found);
    if (Object.keys(found).length) return;
    const [from, to] = timesOf(form);
    const range = { startsAt: toIsoFromLocal(form.date, from), endsAt: toIsoFromLocal(form.date, to) };
    const roomId = Number(form.roomId);
    const repeatWeeks = Number(form.repeatWeeks);
    const body = { kind, content: form.content.trim(), ...range };
    const room = rooms.find(({ id }) => id === roomId);
    impact.save({
      title: `${room?.code ?? ''} · ${formatRange(range.startsAt, range.endsAt)}${isNew && repeatWeeks > 1 ? `, lặp ${repeatWeeks} tuần` : ''}`,
      preview: { kind: 'SCHEDULE', roomId, ...range, ...(isNew ? { repeatWeeks } : { id: item.id }) },
      send: (confirmedImpact) => (isNew
        ? apiFetch('/api/schedules', { method: 'POST', body: { ...body, roomId, repeatWeeks, confirmedImpact } })
        : apiFetch(`/api/schedules/${item.id}`, { method: 'PATCH', body: { ...body, version: item.version, confirmedImpact } })),
    });
  }

  if (impact.dialog) return <ImpactConfirmDialog {...impact.dialog} />;
  return (
    <ConfirmDialog title={`${isNew ? 'Thêm' : 'Sửa'} ${noun}`} confirmLabel={`Lưu ${noun}`} busy={impact.busy} error={impact.error} onConfirm={submit} onClose={onClose}>
      <Field label="Phòng" {...field('roomId')} disabled={!isNew} options={[['', 'Chọn phòng'], ...rooms.map((room) => [room.id, roomTitle(room)])]} />
      <Field label="Nội dung" {...field('content')} />
      <Stack direction="row" spacing={2}>
        <Field label="Ngày" type="date" {...field('date')} />
        <Field label="Nhập theo" {...field('mode')} options={MODES} />
      </Stack>
      <Stack direction="row" spacing={2}>
        {form.mode === 'TIME' && (
          <>
            <Field label="Giờ bắt đầu" type="time" {...field('from')} />
            <Field label="Giờ kết thúc" type="time" {...field('to')} />
          </>
        )}
        {form.mode === 'THEORY' && (
          <>
            <Field label="Từ tiết" {...field('fromPeriod')} options={periodOptions} />
            <Field label="Đến tiết" {...field('toPeriod')} options={periodOptions} />
          </>
        )}
        {form.mode === 'PRACTICE' && <Field label="Ca" {...field('shift')} options={SHIFTS.map(([code, label, from, to]) => [code, `${label} (${from}–${to})`])} />}
      </Stack>
      {isNew && <Field label="Số tuần lặp lại" {...field('repeatWeeks')} helperText="Nhập 1 nếu chỉ diễn ra một buổi." />}
      {isNew && <Typography variant="body2" color="text.secondary">Nhập xong lịch của ngày nào thì sang thẻ “Xác nhận lịch đầy đủ” để mở đặt phòng cho ngày đó.</Typography>}
    </ConfirmDialog>
  );
}

/** Dùng cho cả hai thẻ Lịch học (CLASS) và Lịch thi (EXAM). */
export function SchedulesTab({ kind, rooms }) {
  const noun = kind === 'CLASS' ? 'lịch học' : 'lịch thi';
  return (
    <BusyList rooms={rooms} path="/api/schedules" noun={noun} withdrawLabel="Ngừng áp dụng"
      match={(item) => item.kind === kind} describe={({ content }) => content} Editor={ScheduleEditor} editorProps={{ kind }} />
  );
}
