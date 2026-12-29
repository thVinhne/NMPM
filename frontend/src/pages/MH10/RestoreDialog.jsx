import { useState } from 'react';
import { Stack, Typography } from '@mui/material';
import { apiFetch } from '../../api/client.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { Field } from '../../components/Field.jsx';
import { useAction } from '../../hooks/useAction.js';
import { formatRange, fromLocalInput, toLocalInput } from '../../utils/datetime.js';

export function RestoreDialog({ incident, onRestored, onClose }) {
  const [from, setFrom] = useState(toLocalInput(incident.startsAt));
  const [to, setTo] = useState(toLocalInput(incident.endsAt));
  const [problem, setProblem] = useState('');
  const { busy, error, run } = useAction();

  function confirm() {
    if (!from || !to || to <= from) {
      setProblem('Thời điểm kết thúc phải sau thời điểm bắt đầu');
      return;
    }
    setProblem('');
    run(async () => {
      const body = { version: incident.version, restoreFrom: fromLocalInput(from), restoreTo: fromLocalInput(to) };
      onRestored(await apiFetch(`/api/incidents/${incident.id}/restore`, { method: 'POST', body }));
    });
  }

  return (
    <ConfirmDialog title={`Khôi phục phòng ${incident.room.code}?`} confirmLabel="Xác nhận khôi phục" busy={busy} error={error} onConfirm={confirm} onClose={onClose}>
      <Typography>Sự cố: {formatRange(incident.startsAt, incident.endsAt)}. Chọn khoảng thời gian phòng dùng lại được.</Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <Field label="Dùng lại từ" type="datetime-local" value={from} onChange={setFrom} />
        <Field label="Đến" type="datetime-local" value={to} onChange={setTo} error={problem} />
      </Stack>
      <Typography variant="body2" color="text.secondary">
        Phần thời gian không khôi phục vẫn bị chặn. Sự cố chỉ chuyển sang Đã khắc phục khi không còn khoảng chặn nào.
      </Typography>
    </ConfirmDialog>
  );
}
