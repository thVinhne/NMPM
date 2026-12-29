import { useState } from 'react';
import { Alert, Box, Button, Paper, Stack, Typography } from '@mui/material';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch, serverNow } from '../../api/client.js';
import { ErrorAlert } from '../../components/ErrorAlert.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { useAction } from '../../hooks/useAction.js';
import { useCatalog } from '../../hooks/useCatalog.js';
import { useBookingDraft } from '../../state/bookingDraft.jsx';
import { formatRange, formatTime, toIsoFromLocal } from '../../utils/datetime.js';
import { HoldDialog } from './HoldDialog.jsx';
import { RoomList } from './RoomList.jsx';
import { defaultSearch, SearchForm, serverFieldErrors } from './SearchForm.jsx';

function toCriteria(values) {
  const body = {
    dayPartCode: values.slot,
    startsAt: toIsoFromLocal(values.date, values.from),
    endsAt: toIsoFromLocal(values.date, values.to),
    attendeeCount: Number(values.attendeeCount),
    equipment: Object.entries(values.quantities)
      .filter(([, quantity]) => Number(quantity) > 0)
      .map(([id, quantity]) => ({ equipmentId: Number(id), quantity: Number(quantity) })),
  };
  for (const key of ['campusId', 'buildingId', 'floor']) if (values[key] !== '') body[key] = Number(values[key]);
  return body;
}

function holdRoom(currentHold, body) {
  const create = () => apiFetch('/api/holds', { method: 'POST', body });
  if (!currentHold) return create();
  // Đang giữ một phòng: chuyển lượt giữ đó để không chiếm hai phòng cùng lúc. Hết hạn thì giữ lại từ đầu.
  const move = (version) => apiFetch(`/api/holds/${currentHold.id}`, { method: 'PATCH', body: { ...body, version } });
  return move(currentHold.version)
    // Lần đổi trước đã lưu nhưng mất phản hồi: máy chủ đã tăng version thêm 1. Chỉ chủ chỗ giữ mới đổi được nên gửi lại là an toàn.
    .catch((error) => (error.code === 'STALE_VERSION' ? move(currentHold.version + 1) : Promise.reject(error)))
    .catch((error) => (error.reason === 'HOLD_EXPIRED' ? create() : Promise.reject(error)));
}

export function SearchPage() {
  const { draft, update } = useBookingDraft();
  const catalog = useCatalog();
  const navigate = useNavigate();
  const [result, setResult] = useState(null);
  const [room, setRoom] = useState(null);
  const [notice, setNotice] = useState('');
  const searching = useAction();
  const holding = useAction();
  const values = draft.search ?? defaultSearch();
  const currentHold = draft.hold && new Date(draft.hold.holdExpiresAt) > serverNow() ? draft.hold : null;

  const fieldErrors = serverFieldErrors(searching.error);
  const canKeepRoom = currentHold && result && !result.rooms.some(({ id }) => id === currentHold.room.id);

  // Tiêu chí sai thì không để lại danh sách phòng của lần tìm trước.
  function clearResult() {
    setResult(null);
    setNotice('');
    searching.setError(null);
  }

  function pick(picked) {
    holding.setError(null);
    setRoom(picked);
  }

  function search(criteria) {
    return searching.run(async () => {
      const found = await apiFetch('/api/room-search', { method: 'POST', body: criteria });
      setResult({ ...found, criteria });
    });
  }

  function startSearch(input) {
    setNotice('');
    setResult(null);
    search(toCriteria(input));
  }

  function confirmHold() {
    const { campusId, buildingId, floor, ...need } = result.criteria;
    return holding.run(async () => {
      try {
        const hold = await holdRoom(currentHold, { ...need, roomId: room.id });
        update({ hold: { ...hold, room, attendeeCount: need.attendeeCount, equipment: need.equipment } });
        navigate('/request/new');
      } catch (error) {
        if (error.reason !== 'ROOM_BUSY' && error.reason !== 'ROOM_UNSUITABLE') throw error;
        setRoom(null);
        setNotice(`Phòng ${room.code} vừa có người giữ hoặc không còn phù hợp. Danh sách đã được cập nhật, hãy chọn phòng khác.`);
        search(result.criteria);
      }
    });
  }

  return (
    <>
      <PageHeader title="Tra cứu và chọn phòng" subtitle="Tìm phòng trống theo ngày giờ, số người và thiết bị, rồi giữ phòng để lập hồ sơ." />
      {currentHold && (
        <Alert severity="info" sx={{ mb: 3 }} action={<Button color="inherit" component={Link} to="/request/new">Tiếp tục lập hồ sơ</Button>}>
          Đang giữ phòng {currentHold.room.code} đến {formatTime(currentHold.holdExpiresAt)}. Chọn phòng khác thì chỗ giữ này được chuyển sang phòng mới.
        </Alert>
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '380px 1fr' }, gap: 3, alignItems: 'start' }}>
        <SearchForm values={values} catalog={catalog} busy={searching.busy}
          serverErrors={fieldErrors} onSearch={startSearch} onInvalid={clearResult}
          onChange={(search) => { update({ search }); if (fieldErrors) searching.setError(null); }}
          onReset={() => { update({ search: null }); clearResult(); }} />
        <Stack component="section" spacing={2} aria-labelledby="rooms-title">
          <Typography id="rooms-title" variant="h6" component="h2">Danh sách phòng</Typography>
          <Alert severity="info" icon={false}>Lịch phòng được kiểm tra lại khi xác nhận giữ phòng.</Alert>
          {catalog.error && <ErrorAlert error={catalog.error} onReload={catalog.reload} />}
          {notice && <Alert severity="warning">{notice}</Alert>}
          {searching.error?.code === 'UNDETERMINED'
            ? <Alert severity="warning" action={<Button color="inherit" onClick={() => startSearch(values)}>Thử lại</Button>}>Chưa xác định. Hệ thống chưa tải được lịch phòng.</Alert>
            : <ErrorAlert error={fieldErrors ? null : searching.error} />}
          {searching.busy && !result && <Typography role="status">Đang tìm phòng…</Typography>}
          {!result && !searching.busy && !searching.error && (
            <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
              <Typography color="text.secondary">Nhập tiêu chí rồi chọn “Tìm phòng phù hợp”. Phòng có sức chứa gần nhất với số người sẽ đứng đầu.</Typography>
            </Paper>
          )}
          {result && (
            <>
              <Typography variant="body2" color="text.secondary">
                Kết quả cho {formatRange(result.criteria.startsAt, result.criteria.endsAt)} · {result.criteria.attendeeCount} người
              </Typography>
              {canKeepRoom && (
                <Alert severity="info" action={<Button color="inherit" onClick={() => pick(currentHold.room)}>Giữ {currentHold.room.code} theo tiêu chí này</Button>}>
                  Phòng {currentHold.room.code} không nằm trong danh sách vì đang được chính bạn giữ.
                </Alert>
              )}
              <RoomList rooms={result.rooms} emptyReason={result.emptyReason} buildings={catalog.buildings} busy={searching.busy}
                onSelect={pick} onRetry={() => search(result.criteria)} />
            </>
          )}
        </Stack>
      </Box>
      {room && result && (
        <HoldDialog room={room} criteria={result.criteria} currentHold={currentHold} busy={holding.busy} error={holding.error}
          onConfirm={confirmHold} onClose={() => setRoom(null)} />
      )}
    </>
  );
}
