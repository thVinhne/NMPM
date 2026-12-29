import { useState } from 'react';
import { Alert, Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { apiFetch } from '../../api/client.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { ErrorAlert } from '../../components/ErrorAlert.jsx';
import { Field } from '../../components/Field.jsx';
import { useAction } from '../../hooks/useAction.js';

const KINDS = {
  campuses: { title: 'Cơ sở', fields: [['code', 'Mã cơ sở'], ['name', 'Tên cơ sở']] },
  buildings: { title: 'Tòa', fields: [['campusId', 'Cơ sở'], ['code', 'Mã tòa'], ['name', 'Tên tòa']] },
  equipment: { title: 'Loại thiết bị', fields: [['name', 'Tên thiết bị']] },
};

function CatalogDialog({ kind, item, campuses, onSaved, onClose }) {
  const { title, fields } = KINDS[kind];
  const [form, setForm] = useState(() => Object.fromEntries(fields.map(([name]) => [name, String(item[name] ?? '')])));
  const [errors, setErrors] = useState({});
  const { busy, error, run } = useAction();

  function submit() {
    const found = {};
    for (const [name, label] of fields) {
      const length = form[name].trim().length;
      if (!length) found[name] = `Nhập ${label.toLowerCase()}`;
      else if (length > 100) found[name] = 'Tối đa 100 ký tự';
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    run(async () => {
      const body = Object.fromEntries(fields.map(([name]) => [name, name === 'campusId' ? Number(form[name]) : form[name].trim()]));
      if (item.id) await apiFetch(`/api/${kind}/${item.id}`, { method: 'PATCH', body });
      else await apiFetch(`/api/${kind}`, { method: 'POST', body: kind === 'equipment' ? { ...body, active: true } : body });
      onSaved(`Đã lưu ${title.toLowerCase()} ${body.name}.`);
    });
  }

  // 409 có reason là lỗi nghiệp vụ khác (ví dụ tòa đang có cán bộ phụ trách): hiện thông báo của máy chủ.
  const duplicate = error?.status === 409 && !error.reason;
  return (
    <ConfirmDialog title={`${item.id ? 'Sửa' : 'Thêm'} ${title.toLowerCase()}`} confirmLabel="Lưu" busy={busy} error={duplicate ? null : error}
      onConfirm={submit} onClose={onClose}>
      {duplicate && <Alert severity="error">Mã hoặc tên đã được dùng.</Alert>}
      {fields.map(([name, label]) => (
        <Field key={name} label={label} required value={form[name]} error={errors[name]} onChange={(value) => setForm({ ...form, [name]: value })}
          options={name === 'campusId' ? [['', 'Chọn cơ sở'], ...campuses.map(({ id, name: campus }) => [id, campus])] : undefined} />
      ))}
    </ConfirmDialog>
  );
}

export function CatalogTab({ catalog }) {
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');
  const toggling = useAction();

  function toggle({ id, name, active }) {
    toggling.run(async () => {
      await apiFetch(`/api/equipment/${id}`, { method: 'PATCH', body: { active: !active } });
      setNotice(active ? `Đã ngừng cho chọn mới ${name}. Hồ sơ cũ giữ nguyên.` : `Đã cho chọn lại ${name}.`);
      catalog.reload();
    });
  }

  return (
    <Stack spacing={2}>
      {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
      <ErrorAlert error={toggling.error} />
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 2, alignItems: 'start' }}>
        {Object.entries(KINDS).map(([kind, { title }]) => (
          <Paper key={kind} component="section" variant="outlined" sx={{ p: 2 }} aria-label={title}>
            <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
              <Typography variant="h6" component="h2">{title}</Typography>
              <Button onClick={() => setEditing({ kind, item: {} })} aria-label={`Thêm ${title.toLowerCase()}`}>Thêm</Button>
            </Stack>
            {catalog[kind].map((item) => (
              <Box key={item.id} sx={{ borderTop: 1, borderColor: 'divider', py: 1 }}>
                <Typography>{item.code && `${item.code} · `}{item.name} {item.active === false && <Chip size="small" label="Ngừng cho chọn mới" />}</Typography>
                {kind === 'buildings' && <Typography variant="body2" color="text.secondary">{catalog.campuses.find(({ id }) => id === item.campusId)?.name}</Typography>}
                <Button size="small" onClick={() => setEditing({ kind, item })} aria-label={`Sửa ${item.name}`}>Sửa</Button>
                {kind === 'equipment' && (
                  <Button size="small" disabled={toggling.busy} onClick={() => toggle(item)}
                    aria-label={`${item.active ? 'Ngừng cho chọn mới' : 'Cho chọn lại'} ${item.name}`}>
                    {item.active ? 'Ngừng cho chọn mới' : 'Cho chọn lại'}
                  </Button>
                )}
              </Box>
            ))}
          </Paper>
        ))}
      </Box>
      {editing && (
        <CatalogDialog {...editing} campuses={catalog.campuses} onClose={() => setEditing(null)}
          onSaved={(text) => { setEditing(null); setNotice(text); catalog.reload(); }} />
      )}
    </Stack>
  );
}
