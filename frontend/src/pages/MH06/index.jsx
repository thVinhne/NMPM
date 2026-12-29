import { useState } from 'react';
import { Alert, Button, Paper, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import { apiFetch, serverNow, withQuery } from '../../api/client.js';
import { DataTable } from '../../components/DataTable.jsx';
import { DateRange } from '../../components/DateRange.jsx';
import { Field } from '../../components/Field.jsx';
import { FilterBar } from '../../components/FilterBar.jsx';
import { LoadState } from '../../components/LoadState.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { StatusChip } from '../../components/StatusChip.jsx';
import { useDebounced } from '../../hooks/useDebounced.js';
import { useLoad } from '../../hooks/useLoad.js';
import { formatRange } from '../../utils/datetime.js';
import { REQUEST_STATUS } from '../../utils/labels.js';

const NO_FILTER = { code: '', status: '', from: '', to: '' };

function roomNote(request) {
  if (request.needsManualHandling) return 'Đang bị ảnh hưởng';
  if (new Date(request.endsAt) < serverNow()) return 'Chỉ để tra cứu';
  return { PENDING: 'Đang giữ', APPROVED: 'Đã cấp' }[request.status] ?? 'Chỉ để tra cứu';
}

export function MyRequestsPage() {
  const [filters, setFilters] = useState(NO_FILTER);
  const url = useDebounced(withQuery('/api/requests', { ...filters, code: filters.code.trim() }));
  const state = useLoad(() => apiFetch(url), url);
  const set = (changes) => setFilters((old) => ({ ...old, ...changes }));
  const filtered = Object.values(filters).some(Boolean);
  const items = state.data?.items ?? [];

  return (
    <>
      <PageHeader title="Hồ sơ của tôi" subtitle="Hồ sơ mới gửi nhất đứng đầu.">
        <Button variant="contained" component={Link} to="/search">Tra cứu phòng</Button>
      </PageHeader>
      <FilterBar>
        <Field size="small" label="Mã hồ sơ" placeholder="Tìm theo mã" value={filters.code} onChange={(code) => set({ code })} />
        <Field size="small" label="Trạng thái" value={filters.status} onChange={(status) => set({ status })}
          options={[['', 'Tất cả trạng thái'], ...Object.entries(REQUEST_STATUS)]} />
        <DateRange from={filters.from} to={filters.to} onChange={set} />
      </FilterBar>
      <LoadState {...state}>
        {items.length > 0 && (
          <DataTable label="Hồ sơ của tôi" columns={['Hồ sơ / Hoạt động', 'Lịch sử dụng', 'Trạng thái', 'Phòng', 'Thao tác']}
            rows={items.map((item) => ({
              key: item.id,
              cells: [
                <><strong>{item.code}</strong><br />{item.activityName}</>,
                formatRange(item.startsAt, item.endsAt),
                <StatusChip key="status" {...item} />,
                <>{item.currentRoom.code}<br /><Typography variant="body2" color="text.secondary">{roomNote(item)}</Typography></>,
                <Button key="open" component={Link} to={`/requests/${item.id}`} aria-label={`Xem chi tiết ${item.code}`}>Xem chi tiết</Button>,
              ],
            }))} />
        )}
        {!items.length && filtered && (
          <Alert severity="info" action={<Button color="inherit" onClick={() => setFilters(NO_FILTER)}>Đặt lại bộ lọc</Button>}>
            Không có hồ sơ khớp bộ lọc.
          </Alert>
        )}
        {!items.length && !filtered && (
          <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
            <Typography sx={{ mb: 2 }}>Bạn chưa có hồ sơ nào. Tìm phòng trống để bắt đầu.</Typography>
            <Button variant="contained" component={Link} to="/search">Tìm phòng ngay</Button>
          </Paper>
        )}
      </LoadState>
    </>
  );
}
