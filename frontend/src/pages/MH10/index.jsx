import { useState } from 'react';
import { Alert, Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { useSearchParams } from 'react-router-dom';
import { apiFetch, withQuery } from '../../api/client.js';
import { Field } from '../../components/Field.jsx';
import { LoadState } from '../../components/LoadState.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { useCatalog } from '../../hooks/useCatalog.js';
import { useLoad } from '../../hooks/useLoad.js';
import { formatRange } from '../../utils/datetime.js';
import { placeText } from '../../utils/labels.js';
import { AffectedRequestCard } from './AffectedRequestCard.jsx';
import { IncidentForm } from './IncidentForm.jsx';
import { RestoreDialog } from './RestoreDialog.jsx';

const incidentCode = (id) => `SC-${String(id).padStart(3, '0')}`;

function EventLookup({ onOpen }) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  function submit(event) {
    event.preventDefault();
    const valid = /^[1-9]\d{0,14}$/.test(code.trim());
    setProblem(valid ? '' : 'Nhập mã sự kiện là số');
    if (valid) onOpen(code.trim());
  }
  return (
    <Stack component="form" noValidate direction="row" spacing={1} onSubmit={submit} sx={{ alignItems: 'flex-start', maxWidth: 460 }}>
      <Field size="small" label="Mã sự kiện do quản trị viên chuyển" value={code} onChange={setCode} error={problem} />
      <Button type="submit" variant="outlined" sx={{ flexShrink: 0 }}>Mở sự kiện</Button>
    </Stack>
  );
}

function IncidentCard({ incident, buildings, selected, onSelect, onRestore }) {
  const open = incident.status === 'UNRESOLVED';
  return (
    <Paper component="article" variant="outlined" aria-label={`Sự cố ${incidentCode(incident.id)}`} sx={{ p: 2, ...(selected && { borderColor: 'primary.main', borderWidth: 2 }) }}>
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', justifyContent: 'space-between', mb: 1 }}>
        <Typography sx={{ fontWeight: 700 }}>{incidentCode(incident.id)} · Phòng {incident.room.code}</Typography>
        <Chip size="small" color={open ? 'warning' : 'success'} label={open ? 'Chưa khắc phục' : 'Đã khắc phục'} />
      </Stack>
      <Typography variant="body2" color="text.secondary">{placeText(incident.room, buildings)}</Typography>
      <Typography>{formatRange(incident.startsAt, incident.endsAt)}</Typography>
      <Typography color="text.secondary" sx={{ mb: 1, overflowWrap: 'anywhere' }}>{incident.description}</Typography>
      <Button onClick={onSelect} disabled={selected}>Xem hồ sơ bị ảnh hưởng</Button>
      {open && <Button onClick={onRestore}>Khôi phục phòng</Button>}
    </Paper>
  );
}

export function IncidentsPage() {
  const [params, setParams] = useSearchParams();
  const eventId = /^[1-9]\d*$/.test(params.get('eventId') ?? '') ? params.get('eventId') : '';
  const catalog = useCatalog();
  // Danh sách sự cố và hồ sơ là hai nguồn riêng: sự kiện từ MH11 có thể có hồ sơ mà không có sự cố.
  const incidents = useLoad(() => apiFetch('/api/incidents'));
  const impacts = useLoad(() => apiFetch(withQuery('/api/impacts', { eventId })), eventId);
  const [creating, setCreating] = useState(false);
  const [restoring, setRestoring] = useState(null);
  const [notice, setNotice] = useState(null);

  function refresh() {
    incidents.reload();
    impacts.reload();
  }

  function onCreated({ eventId: created, impact }) {
    setCreating(false);
    const { invalidatedHolds, pendingRequestIds, approvedRequestIds } = impact;
    setNotice(<>Đã ghi nhận sự cố. {invalidatedHolds} chỗ giữ tạm bị hủy, {pendingRequestIds.length} hồ sơ Chờ xử lý và {approvedRequestIds.length} hồ sơ Đã duyệt bị ảnh hưởng.</>);
    setParams({ eventId: String(created) });
    refresh();
  }

  function onRestored({ results }) {
    const codes = new Map((impacts.data?.items ?? []).map(({ requestId, requestCode }) => [requestId, requestCode]));
    setRestoring(null);
    setNotice(
      <>
        Đã khôi phục phòng. {!results.length && 'Không có hồ sơ nào cần cập nhật.'}
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {results.map(({ requestId, resolution }) => (
            <li key={requestId}>{codes.get(requestId) ?? `Hồ sơ số ${requestId}`}: {resolution === 'RESTORED' ? 'dùng lại phòng bình thường' : 'vẫn cần xử lý thủ công vì còn nguyên nhân khác'}</li>
          ))}
        </ul>
      </>,
    );
    refresh();
  }

  const list = incidents.data?.items ?? [];
  const affected = impacts.data?.items ?? [];
  const selected = list.find((incident) => String(incident.eventId) === eventId);
  return (
    <>
      <PageHeader title="Sự cố phòng" subtitle="Ghi nhận phòng hỏng, đổi phòng cho hồ sơ đã duyệt và khôi phục phòng.">
        <Button variant="contained" onClick={() => setCreating(true)}>Ghi nhận sự cố</Button>
      </PageHeader>
      <Stack spacing={2} sx={{ mb: 3 }}>
        <Alert severity="info">Hồ sơ Chờ xử lý về hàng chờ. Hồ sơ Đã duyệt bị ảnh hưởng được báo qua email.</Alert>
        {notice && <Alert severity="success" onClose={() => setNotice(null)}>{notice}</Alert>}
        {!eventId && <EventLookup onOpen={(code) => setParams({ eventId: code })} />}
        {eventId && (
          <Alert severity="info" action={<Button color="inherit" onClick={() => setParams({})}>Xem tất cả</Button>}>
            Đang xem sự kiện số {eventId}.
            {incidents.data && !selected && ' Sự kiện này do quản trị viên đổi phòng hoặc lịch, chưa có sự cố kèm theo. Xử lý từng hồ sơ trong danh sách bên dưới.'}
          </Alert>
        )}
      </Stack>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '2fr 3fr' }, gap: 3, alignItems: 'start' }}>
        <Stack component="section" spacing={2} aria-labelledby="incidents-title">
          <Typography id="incidents-title" variant="h6" component="h2">Danh sách sự cố</Typography>
          <LoadState {...incidents}>
            <Stack spacing={2}>
              {!list.length && <Alert severity="info" icon={false}>Chưa ghi nhận sự cố nào.</Alert>}
              {list.map((incident) => (
                <IncidentCard key={incident.id} incident={incident} buildings={catalog.buildings} selected={incident === selected}
                  onSelect={() => setParams({ eventId: String(incident.eventId) })} onRestore={() => setRestoring(incident)} />
              ))}
            </Stack>
          </LoadState>
        </Stack>
        <Stack component="section" spacing={2} aria-labelledby="affected-title">
          <Typography id="affected-title" variant="h6" component="h2">Hồ sơ bị ảnh hưởng</Typography>
          <LoadState {...impacts}>
            <Stack spacing={2}>
              {!affected.length && <Alert severity="success" icon={false}>Không có hồ sơ nào đang bị ảnh hưởng.</Alert>}
              {affected.map((impact) => (
                <AffectedRequestCard key={`${impact.eventId}-${impact.requestId}`} impact={impact} equipment={catalog.equipment}
                  onChanged={(text) => { setNotice(text); refresh(); }} />
              ))}
            </Stack>
          </LoadState>
        </Stack>
      </Box>
      {creating && <IncidentForm eventId={eventId && !selected ? eventId : ''}
        roomId={eventId ? (selected ?? affected[0])?.room.id : ''} onCreated={onCreated} onClose={() => setCreating(false)} />}
      {restoring && <RestoreDialog incident={restoring} onRestored={onRestored} onClose={() => setRestoring(null)} />}
    </>
  );
}
