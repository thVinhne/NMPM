import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, FormControlLabel, Paper, Stack, Typography } from '@mui/material';
import { apiFetch, withQuery } from '../../api/client.js';
import { ErrorAlert } from '../../components/ErrorAlert.jsx';
import { Field } from '../../components/Field.jsx';
import { LoadState } from '../../components/LoadState.jsx';
import { useAction } from '../../hooks/useAction.js';
import { useLoad } from '../../hooks/useLoad.js';
import { roomTitle } from '../../utils/labels.js';

const UNCONFIRMED = { classComplete: false, examComplete: false };

function CoverageForm({ roomId, date }) {
  const query = { roomId, date };
  const state = useLoad(async () => {
    try {
      return await apiFetch(withQuery('/api/schedule-coverage', query));
    } catch (error) {
      if (error.status === 404) return UNCONFIRMED; // 404 nghĩa là ngày này chưa ai xác nhận.
      throw error;
    }
  });
  const [flags, setFlags] = useState(UNCONFIRMED);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  useEffect(() => {
    if (state.data) setFlags({ classComplete: state.data.classComplete, examComplete: state.data.examComplete });
  }, [state.data]);

  const box = (name, label) => (
    <FormControlLabel label={label}
      control={<Checkbox checked={flags[name]} onChange={(event) => { setSaved(false); setFlags({ ...flags, [name]: event.target.checked }); }} />} />
  );
  const save = () => run(async () => {
    await apiFetch('/api/schedule-coverage', { method: 'PUT', body: { roomId: Number(roomId), date, ...flags } });
    setSaved(true);
  });
  const complete = flags.classComplete && flags.examComplete;
  return (
    <LoadState {...state}>
      <Stack spacing={2}>
        {box('classComplete', 'Lịch học của ngày này đã nhập đủ')}
        {box('examComplete', 'Lịch thi của ngày này đã nhập đủ')}
        <Alert severity={complete ? 'success' : 'warning'}>
          {complete ? 'Khi lưu, người đăng ký chọn được phòng trong ngày này nếu còn trống.' : 'Phòng sẽ hiện “Chưa xác định” khi tìm trong ngày này.'}
        </Alert>
        <ErrorAlert error={error} />
        {saved && <Alert severity="success">Đã lưu xác nhận.</Alert>}
        <div><Button variant="contained" onClick={save} disabled={busy}>Lưu xác nhận</Button></div>
      </Stack>
    </LoadState>
  );
}

export function CoverageTab({ rooms }) {
  const [roomId, setRoomId] = useState('');
  const [date, setDate] = useState('');
  return (
    <Paper variant="outlined" sx={{ p: 3, maxWidth: 640 }}>
      <Stack spacing={2}>
        <Typography>Chọn phòng và ngày, rồi xác nhận lịch đã nhập đủ.</Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <Field label="Phòng" value={roomId} onChange={setRoomId} options={[['', 'Chọn phòng'], ...rooms.map((room) => [room.id, roomTitle(room)])]} />
          <Field label="Ngày" type="date" value={date} onChange={setDate} />
        </Stack>
        {roomId && date && <CoverageForm key={`${roomId}-${date}`} roomId={roomId} date={date} />}
      </Stack>
    </Paper>
  );
}
