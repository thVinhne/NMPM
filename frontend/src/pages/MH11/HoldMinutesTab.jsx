import { useState } from 'react';
import { Alert, Button, Paper, Stack, Typography } from '@mui/material';
import { apiFetch } from '../../api/client.js';
import { ErrorAlert } from '../../components/ErrorAlert.jsx';
import { Field } from '../../components/Field.jsx';
import { LoadState } from '../../components/LoadState.jsx';
import { useAction } from '../../hooks/useAction.js';
import { useLoad } from '../../hooks/useLoad.js';

export function HoldMinutesTab() {
  const state = useLoad(() => apiFetch('/api/config/hold-minutes'));
  const [typed, setTyped] = useState(null);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState(false);
  const { busy, error, setError, run } = useAction();
  const value = typed ?? String(state.data?.valueMinutes ?? '');

  function reload() {
    setTyped(null);
    setError(null);
    state.reload();
  }

  function submit(event) {
    event.preventDefault();
    setSaved(false);
    const valid = /^[1-9]\d{0,8}$/.test(value.trim());
    setProblem(valid ? '' : 'Nhập số phút là số nguyên lớn hơn 0');
    if (!valid) return;
    run(async () => {
      await apiFetch('/api/config/hold-minutes', { method: 'PUT', body: { valueMinutes: Number(value), version: state.data.version } });
      setSaved(true);
      setTyped(null);
      state.reload();
    });
  }

  return (
    <LoadState {...state}>
      {state.data && (
        <Paper component="form" noValidate onSubmit={submit} variant="outlined" sx={{ p: 3, maxWidth: 480 }}>
          <Stack spacing={2}>
            <Typography>Đang áp dụng: <strong>{state.data.valueMinutes} phút</strong>. Thay đổi chỉ áp dụng cho lượt giữ mới.</Typography>
            <Field label="Số phút giữ chỗ" required value={value} onChange={setTyped} error={problem} />
            {error && <ErrorAlert error={error} onReload={error.code === 'STALE_VERSION' ? reload : undefined} />}
            {saved && <Alert severity="success">Đã lưu thời gian giữ chỗ.</Alert>}
            <div><Button type="submit" variant="contained" disabled={busy}>Lưu</Button></div>
          </Stack>
        </Paper>
      )}
    </LoadState>
  );
}
