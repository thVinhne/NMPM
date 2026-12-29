import { Box, Tab, Tabs } from '@mui/material';
import { useSearchParams } from 'react-router-dom';
import { apiFetch } from '../../api/client.js';
import { ErrorAlert } from '../../components/ErrorAlert.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { useCatalog } from '../../hooks/useCatalog.js';
import { useLoad } from '../../hooks/useLoad.js';
import { BlocksTab } from './BlocksTab.jsx';
import { CatalogTab } from './CatalogTab.jsx';
import { CoverageTab } from './CoverageTab.jsx';
import { HoldMinutesTab } from './HoldMinutesTab.jsx';
import { RoomsTab } from './RoomsTab.jsx';
import { SchedulesTab } from './SchedulesTab.jsx';

const TABS = [
  ['rooms', 'Phòng'], ['catalog', 'Danh mục'], ['classes', 'Lịch học'], ['exams', 'Lịch thi'],
  ['blocks', 'Khoảng chặn'], ['coverage', 'Xác nhận lịch đầy đủ'], ['hold', 'Thời gian giữ chỗ'],
];

export function RoomAdminPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([value]) => value === params.get('tab')) ? params.get('tab') : 'rooms';
  const catalog = useCatalog();
  // Đọc lại khi đổi thẻ để phòng vừa thêm có ngay trong ô chọn phòng.
  const allRooms = useLoad(() => apiFetch('/api/rooms'), tab);
  const rooms = allRooms.data?.items ?? [];

  return (
    <>
      <PageHeader title="Phòng và lịch bận" />
      <Tabs value={tab} onChange={(_, value) => setParams({ tab: value })} variant="scrollable" allowScrollButtonsMobile
        aria-label="Nhóm cấu hình" sx={{ mb: 3, borderBottom: 1, borderColor: 'divider' }}>
        {TABS.map(([value, label]) => <Tab key={value} value={value} label={label} />)}
      </Tabs>
      {catalog.error && <ErrorAlert error={catalog.error} onReload={catalog.reload} sx={{ mb: 2 }} />}
      {allRooms.error && <ErrorAlert error={allRooms.error} onReload={allRooms.reload} sx={{ mb: 2 }} />}
      <Box role="tabpanel" aria-label={TABS.find(([value]) => value === tab)[1]}>
        {tab === 'rooms' && <RoomsTab catalog={catalog} />}
        {tab === 'catalog' && <CatalogTab catalog={catalog} />}
        {tab === 'classes' && <SchedulesTab key="CLASS" kind="CLASS" rooms={rooms} />}
        {tab === 'exams' && <SchedulesTab key="EXAM" kind="EXAM" rooms={rooms} />}
        {tab === 'blocks' && <BlocksTab rooms={rooms} />}
        {tab === 'coverage' && <CoverageTab rooms={rooms} />}
        {tab === 'hold' && <HoldMinutesTab />}
      </Box>
    </>
  );
}
