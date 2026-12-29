import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Paper, Stack, Typography } from '@mui/material';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { ErrorAlert } from '../../components/ErrorAlert.jsx';
import { Field } from '../../components/Field.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { useAction } from '../../hooks/useAction.js';
import { useCatalog } from '../../hooks/useCatalog.js';
import { useServerClock } from '../../hooks/useServerClock.js';
import { useBookingDraft } from '../../state/bookingDraft.jsx';
import { formatRange } from '../../utils/datetime.js';
import { equipmentText, roomTitle } from '../../utils/labels.js';
import { newUuid } from '../../utils/uuid.js';
import { HoldBanner } from './HoldBanner.jsx';

const LIMITS = { unitName: ['đơn vị', 100], activityName: ['tên hoạt động', 100], purpose: ['mục đích sử dụng', 500] };

function validate(form) {
  const errors = {};
  for (const [name, [label, max]] of Object.entries(LIMITS)) {
    const length = form[name].trim().length;
    if (!length) errors[name] = `Nhập ${label}`;
    else if (length > max) errors[name] = `Tối đa ${max} ký tự (đang có ${length})`;
  }
  return errors;
}

function Submitted({ request }) {
  return (
    <Paper variant="outlined" sx={{ p: 4, maxWidth: 560, mx: 'auto', bgcolor: '#e9f5ed', color: '#20563f' }}>
      <Typography variant="h5" component="h1" gutterBottom>Đã tiếp nhận hồ sơ</Typography>
      <Typography sx={{ mb: 1 }}><strong>{request.code}</strong> · Chờ xử lý</Typography>
      <Typography sx={{ mb: 3 }}>Hồ sơ đã lưu. Hệ thống đang kiểm tra tình trạng gửi email xác nhận tới địa chỉ trong tài khoản. Kết quả xét duyệt cũng được báo qua email.</Typography>
      <Stack direction="row" useFlexGap spacing={2} sx={{ flexWrap: 'wrap' }}>
        <Button variant="contained" component={Link} to={`/requests/${request.id}`}>Xem chi tiết hồ sơ</Button>
        <Button component={Link} to="/search">Đặt phòng khác</Button>
      </Stack>
    </Paper>
  );
}

function RequestForm({ hold, onSubmitted }) {
  const { user } = useAuth();
  const { draft, update, clear } = useBookingDraft();
  const { equipment } = useCatalog();
  const navigate = useNavigate();
  const now = useServerClock();
  const sending = useAction();
  const dropping = useAction();
  const [errors, setErrors] = useState({});
  const [reviewing, setReviewing] = useState(false);
  const [confirmDrop, setConfirmDrop] = useState(false);
  const [holdLost, setHoldLost] = useState(false);

  const form = draft.form ?? { unitName: user.defaultUnitName ?? '', activityName: '', purpose: '' };
  // Không rõ máy chủ đã lưu hay chưa: khóa nội dung cho tới khi gửi lại cùng mã thao tác.
  const lost = Boolean(sending.error) && (sending.error.status === 0 || sending.error.status >= 500);
  const timedOut = new Date(hold.holdExpiresAt) <= now;
  const expired = holdLost || timedOut;

  function chooseRoom() {
    // Chỗ giữ đã mất hiệu lực thì bỏ khỏi bản nháp, MH04 không báo nhầm là còn giữ phòng.
    if (expired) update({ hold: null });
    navigate('/search');
  }

  const { run } = sending;
  const send = useCallback(() => run(async () => {
    const content = {
      holdId: hold.id, unitName: form.unitName.trim(), activityName: form.activityName.trim(), purpose: form.purpose.trim(),
    };
    const key = JSON.stringify(content);
    // Cùng nội dung thì giữ mã thao tác cũ, nhờ vậy gửi lại không tạo hồ sơ thứ hai.
    const operation = draft.operation?.key === key ? draft.operation : { key, id: newUuid() };
    update({ operation });
    try {
      const request = await apiFetch('/api/requests', { method: 'POST', body: { ...content, operationId: operation.id } });
      onSubmitted(request);
      clear();
    } catch (error) {
      if (['HOLD_EXPIRED', 'ROOM_BUSY', 'ROOM_UNSUITABLE', 'START_TIME_PASSED'].includes(error.reason)) setHoldLost(true);
      throw error;
    }
  }), [run, hold.id, form.unitName, form.activityName, form.purpose, draft.operation, update, clear, onSubmitted]);

  useEffect(() => {
    if (!lost) return undefined;
    window.addEventListener('online', send);
    return () => window.removeEventListener('online', send);
  }, [lost, send]);

  const field = (name) => ({
    name, value: form[name], error: errors[name], disabled: reviewing, required: true,
    onChange: (value) => {
      update({ form: { ...form, [name]: value } });
      setErrors((old) => ({ ...old, [name]: undefined }));
    },
  });

  function review(event) {
    event.preventDefault();
    const found = validate(form);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) event.currentTarget.elements[first].focus();
    else setReviewing(true);
  }

  async function drop() {
    const dropped = await dropping.run(async () => {
      await apiFetch(`/api/holds/${hold.id}`, { method: 'DELETE' });
      return true;
    });
    if (!dropped) return;
    clear();
    navigate('/search');
  }

  return (
    <>
      <PageHeader title="Lập và gửi hồ sơ" />
      {!(lost && expired) && <HoldBanner hold={hold} now={now} expired={expired} lost={holdLost && !timedOut} onChooseRoom={chooseRoom} />}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '3fr 2fr' }, gap: 3, alignItems: 'start' }}>
        <Paper component="form" noValidate onSubmit={review} variant="outlined" sx={{ p: 3 }} aria-label="Thông tin hoạt động">
          <Stack spacing={2.5}>
            <Typography variant="h6" component="h2">Thông tin hoạt động</Typography>
            <Field label="Đơn vị" {...field('unitName')} />
            <Field label="Tên hoạt động" {...field('activityName')} />
            <Field label="Mục đích sử dụng" multiline minRows={4} helperText={`${form.purpose.trim().length}/500 ký tự`} {...field('purpose')} />
            <Typography variant="body2" color="text.secondary">
              Người liên hệ: {user.fullName} · {user.phone} · {user.email} (từ tài khoản)
            </Typography>
            {!reviewing && <Button type="submit" variant="contained" disabled={expired}>Kiểm tra và gửi</Button>}
          </Stack>
        </Paper>
        <Paper component="section" variant="outlined" sx={{ p: 3 }} aria-labelledby="review-title">
          <Stack spacing={1.5}>
            <Typography id="review-title" variant="h6" component="h2">{reviewing ? 'Kiểm tra và gửi' : 'Phòng và lịch đang giữ'}</Typography>
            <Typography sx={{ fontWeight: 700 }}>{roomTitle(hold.room)}</Typography>
            <Typography>{formatRange(hold.startsAt, hold.endsAt)}</Typography>
            <Typography>{hold.attendeeCount} người · {equipmentText(hold.equipment, equipment)}</Typography>
            {reviewing && (
              <>
                <Typography>{form.unitName}</Typography>
                <Typography>{form.activityName}</Typography>
                <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{form.purpose}</Typography>
                {lost
                  ? <Alert severity="warning" action={<Button color="inherit" onClick={send}>Kiểm tra lại</Button>}>Mất kết nối. Hệ thống sẽ kiểm tra kết quả sau khi kết nối lại.</Alert>
                  : <ErrorAlert error={sending.error?.reason === 'HOLD_EXPIRED' ? null : sending.error} />}
                <Stack direction="row" spacing={1}>
                  <Button disabled={sending.busy || lost} onClick={() => { sending.setError(null); setReviewing(false); }}>Quay lại sửa</Button>
                  <Button variant="contained" onClick={send} disabled={sending.busy || lost || expired}>{sending.busy ? 'Đang gửi' : 'Gửi hồ sơ'}</Button>
                </Stack>
              </>
            )}
            <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', borderTop: 1, borderColor: 'divider', pt: 2 }}>
              <Button onClick={chooseRoom} disabled={sending.busy || lost}>Đổi phòng hoặc nhu cầu</Button>
              <Button color="error" onClick={() => setConfirmDrop(true)} disabled={sending.busy || lost}>Bỏ đăng ký</Button>
            </Stack>
          </Stack>
        </Paper>
      </Box>
      {confirmDrop && (
        <ConfirmDialog title="Bỏ đăng ký?" confirmLabel="Xác nhận bỏ đăng ký" danger busy={dropping.busy} error={dropping.error}
          onConfirm={drop} onClose={() => setConfirmDrop(false)}>
          <Typography>Phòng {hold.room.code} sẽ được trả lại ngay và nội dung đã nhập bị xóa.</Typography>
        </ConfirmDialog>
      )}
    </>
  );
}

export function RequestFormPage() {
  const { draft } = useBookingDraft();
  const [submitted, setSubmitted] = useState(null);
  if (submitted) return <Submitted request={submitted} />;
  if (!draft.hold) {
    return (
      <Paper variant="outlined" sx={{ p: 4, maxWidth: 560, mx: 'auto' }}>
        <Typography variant="h5" component="h1" gutterBottom>Chưa giữ phòng</Typography>
        <Typography sx={{ mb: 3 }}>Cần chọn và giữ một phòng trước khi lập hồ sơ.</Typography>
        <Button variant="contained" component={Link} to="/search">Tra cứu phòng</Button>
      </Paper>
    );
  }
  return <RequestForm key={draft.hold.id} hold={draft.hold} onSubmitted={setSubmitted} />;
}
