import { useState } from 'react';
import { Typography } from '@mui/material';
import { apiFetch } from '../../api/client.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { Field } from '../../components/Field.jsx';
import { useAction } from '../../hooks/useAction.js';

export function CancelDialog({ request, onDone, onFailed, onClose }) {
  const [reason, setReason] = useState('');
  const { busy, run } = useAction();
  const tooLong = reason.trim().length > 500;

  function confirm() {
    return run(async () => {
      const body = { version: request.version, ...(reason.trim() && { reason: reason.trim() }) };
      try {
        await apiFetch(`/api/requests/${request.id}/cancel`, { method: 'POST', body });
        onDone();
      } catch (error) {
        onFailed(error);
      }
    });
  }

  return (
    <ConfirmDialog title={`Hủy hồ sơ ${request.code}?`} confirmLabel="Xác nhận hủy" danger busy={busy} disabled={tooLong}
      onConfirm={confirm} onClose={onClose}>
      <Typography>Sau khi xác nhận, lịch giữ sẽ được giải phóng cho phòng {request.currentRoom.code}. Không thể hoàn tác.</Typography>
      <Field label="Lý do (tùy chọn)" multiline minRows={2} value={reason} onChange={setReason} error={tooLong && 'Tối đa 500 ký tự'} />
    </ConfirmDialog>
  );
}
