import { useState } from 'react';
import { Button, Chip, Stack, Typography } from '@mui/material';
import { apiFetch, withQuery } from '../../api/client.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { DataTable } from '../../components/DataTable.jsx';
import { Field } from '../../components/Field.jsx';
import { FilterBar } from '../../components/FilterBar.jsx';
import { LoadState } from '../../components/LoadState.jsx';
import { useAction } from '../../hooks/useAction.js';
import { useLoad } from '../../hooks/useLoad.js';
import { formatRange } from '../../utils/datetime.js';
import { roomTitle } from '../../utils/labels.js';
import { SavedNotice } from './SavedNotice.jsx';

function WithdrawDialog({ path, item, action, onDone, onClose }) {
  const { busy, error, run } = useAction();
  const withdraw = () => run(async () => {
    await apiFetch(`${path}/${item.id}`, { method: 'PATCH', body: { version: item.version, active: false } });
    onDone();
  });
  return (
    <ConfirmDialog title={`${action}?`} confirmLabel={action} danger busy={busy} error={error} onConfirm={withdraw} onClose={onClose}>
      <Typography>{item.content ?? item.reason} · {formatRange(item.startsAt, item.endsAt)}</Typography>
      <Typography color="text.secondary">Dòng này vẫn nằm trong danh sách để tra cứu.</Typography>
    </ConfirmDialog>
  );
}

/** Danh sách dùng chung cho lịch học, lịch thi và khoảng chặn. `Editor` là hộp thêm/sửa của từng thẻ. */
export function BusyList({ rooms, path, noun, withdrawLabel, describe, match = () => true, locked = () => false, Editor, editorProps }) {
  const [filters, setFilters] = useState({ roomId: '', date: '' });
  const url = withQuery(path, filters);
  const state = useLoad(() => apiFetch(url), url);
  const [editing, setEditing] = useState(null);
  const [withdrawing, setWithdrawing] = useState(null);
  const [notice, setNotice] = useState(null);
  const items = (state.data?.items ?? []).filter(match);
  const nameOf = (roomId) => { const room = rooms.find(({ id }) => id === roomId); return room ? roomTitle(room) : `Phòng số ${roomId}`; };

  return (
    <Stack spacing={2}>
      {notice && <SavedNotice {...notice} onClose={() => setNotice(null)} />}
      <FilterBar>
        <Field size="small" label="Phòng" value={filters.roomId} onChange={(roomId) => setFilters({ ...filters, roomId })}
          options={[['', 'Tất cả phòng'], ...rooms.map((room) => [room.id, roomTitle(room)])]} />
        <Field size="small" label="Ngày" type="date" value={filters.date} onChange={(date) => setFilters({ ...filters, date })} />
        <Button variant="contained" onClick={() => setEditing({ roomId: filters.roomId })}>Thêm {noun}</Button>
      </FilterBar>
      <LoadState {...state}>
        {items.length > 0
          ? (
            <DataTable label={`Danh sách ${noun}`} columns={['Phòng', 'Thời gian', 'Nội dung', 'Trạng thái', 'Thao tác']}
              rows={items.map((item) => ({
                key: item.id,
                cells: [
                  nameOf(item.roomId), formatRange(item.startsAt, item.endsAt), describe(item),
                  <Chip key="status" size="small" variant="outlined" color={item.active ? 'success' : 'default'} label={item.active ? 'Đang áp dụng' : 'Ngừng áp dụng'} />,
                  item.active && !locked(item) && (
                    <>
                      <Button onClick={() => setEditing(item)} aria-label={`Sửa ${noun} ${describe(item)}`}>Sửa</Button>
                      <Button color="error" onClick={() => setWithdrawing(item)} aria-label={`${withdrawLabel} ${describe(item)}`}>{withdrawLabel}</Button>
                    </>
                  ),
                ],
              }))} />
          )
          : <Typography>Chưa có {noun} nào khớp bộ lọc.</Typography>}
      </LoadState>
      {editing && (
        <Editor item={editing} rooms={rooms} noun={noun} {...editorProps} onClose={() => setEditing(null)}
          onSaved={(text, eventIds) => { setEditing(null); setNotice({ text, eventIds }); state.reload(); }} />
      )}
      {withdrawing && (
        <WithdrawDialog path={path} item={withdrawing} action={withdrawLabel} onClose={() => setWithdrawing(null)}
          onDone={() => { setWithdrawing(null); setNotice({ text: `Đã cập nhật ${noun}.`, eventIds: [] }); state.reload(); }} />
      )}
    </Stack>
  );
}
