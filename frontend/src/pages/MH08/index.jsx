import { useState } from 'react';
import { Alert, Button, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import { apiFetch, withQuery } from '../../api/client.js';
import { DataTable } from '../../components/DataTable.jsx';
import { DateRange } from '../../components/DateRange.jsx';
import { Field } from '../../components/Field.jsx';
import { FilterBar } from '../../components/FilterBar.jsx';
import { LoadState } from '../../components/LoadState.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { StatusChip } from '../../components/StatusChip.jsx';
import { useDebounced } from '../../hooks/useDebounced.js';
import { useLoad } from '../../hooks/useLoad.js';
import { formatDateTime, formatRange } from '../../utils/datetime.js';

const NO_FILTER = { query: '', unitName: '', from: '', to: '' };

export function StaffQueuePage() {
  const [filters, setFilters] = useState(NO_FILTER);
  const url = useDebounced(withQuery('/api/staff/requests', { ...filters, query: filters.query.trim(), unitName: filters.unitName.trim() }));
  const state = useLoad(() => apiFetch(url), url);
  const set = (changes) => setFilters((old) => ({ ...old, ...changes }));
  const filtered = Object.values(filters).some(Boolean);
  const items = state.data?.items ?? [];

  return (
    <>
      <PageHeader title="Hồ sơ cần xử lý" subtitle="Hồ sơ Chờ xử lý trong phạm vi được giao. Hồ sơ gửi sớm nhất đứng đầu.">
        <Button variant="outlined" onClick={state.reload} disabled={state.loading}>Tải lại danh sách</Button>
      </PageHeader>
      <FilterBar>
        <Field size="small" label="Tìm hồ sơ" placeholder="Mã hồ sơ hoặc hoạt động" value={filters.query} onChange={(query) => set({ query })} />
        <Field size="small" label="Đơn vị" placeholder="Tất cả đơn vị" value={filters.unitName} onChange={(unitName) => set({ unitName })} />
        <DateRange from={filters.from} to={filters.to} onChange={set} />
      </FilterBar>
      <LoadState {...state}>
        {items.length > 0
          ? (
            <DataTable label="Hồ sơ cần xử lý" columns={['Hồ sơ', 'Gửi hồ sơ / Lịch dùng', 'Phòng đang giữ', 'Trạng thái', 'Thao tác']}
              rows={items.map((item) => ({
                key: item.id,
                cells: [
                  <><strong>{item.code}</strong><br />{item.activityName}<Typography variant="body2" color="text.secondary">{item.unitName}</Typography></>,
                  <>Gửi {formatDateTime(item.submittedAt)}<br />Dùng {formatRange(item.startsAt, item.endsAt)}</>,
                  item.currentRoom.code,
                  <StatusChip key="status" {...item} />,
                  <Button key="open" variant="outlined" component={Link} to={`/staff/requests/${item.id}`} aria-label={`Mở hồ sơ ${item.code}`}>Mở hồ sơ</Button>,
                ],
              }))} />
          )
          : (
            <Alert severity="info" action={filtered && <Button color="inherit" onClick={() => setFilters(NO_FILTER)}>Đặt lại bộ lọc</Button>}>
              {filtered ? 'Không có hồ sơ khớp bộ lọc.' : 'Không còn hồ sơ nào chờ xử lý.'}
            </Alert>
          )}
      </LoadState>
    </>
  );
}
