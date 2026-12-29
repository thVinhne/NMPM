import { useState } from 'react';
import { Alert, Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { apiFetch, withQuery } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { DataTable } from '../../components/DataTable.jsx';
import { Field } from '../../components/Field.jsx';
import { LoadState } from '../../components/LoadState.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { PasswordField } from '../../components/PasswordField.jsx';
import { InfoList } from '../../components/RequestInfo.jsx';
import { useAction } from '../../hooks/useAction.js';
import { useCatalog } from '../../hooks/useCatalog.js';
import { useDebounced } from '../../hooks/useDebounced.js';
import { useLoad } from '../../hooks/useLoad.js';
import { formatDateTime } from '../../utils/datetime.js';
import { ROLES } from '../../utils/labels.js';
import { isStrongPassword, PASSWORD_RULE } from '../../utils/validation.js';
import { AccountForm, RoleForm } from './AccountForm.jsx';

const ACTIONS = {
  lock: ['Khóa tài khoản', 'Đã khóa tài khoản'],
  unlock: ['Mở khóa tài khoản', 'Đã mở khóa tài khoản'],
  'reset-password': ['Đặt lại mật khẩu', 'Đã đặt lại mật khẩu của'],
};

function StatusLabel({ status }) {
  return <Chip size="small" variant="outlined" color={status === 'ACTIVE' ? 'success' : 'error'} label={status === 'ACTIVE' ? 'Hoạt động' : 'Bị khóa'} />;
}

function ActionDialog({ action, account, onSaved, onStale, onClose }) {
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const { busy, error, run } = useAction();
  const [title, done] = ACTIONS[action];
  const resetting = action === 'reset-password';

  function confirm() {
    if (resetting && !isStrongPassword(password)) {
      setProblem('Mật khẩu chưa đạt yêu cầu');
      return;
    }
    run(async () => {
      try {
        const body = { version: account.version, ...(resetting && { password }) };
        onSaved(await apiFetch(`/api/accounts/${account.id}/${action}`, { method: 'POST', body }), `${done} ${account.fullName}.`);
      } catch (cause) {
        if (cause.code !== 'STALE_VERSION') throw cause;
        onStale();
      }
    });
  }

  return (
    <ConfirmDialog title={`${title} ${account.fullName}?`} confirmLabel={`Xác nhận ${title.toLowerCase()}`} danger={action === 'lock'}
      busy={busy} error={error} onConfirm={confirm} onClose={onClose}>
      <Typography>{account.email}</Typography>
      {action === 'unlock'
        ? <Typography>Người dùng đăng nhập lại được bằng mật khẩu hiện tại.</Typography>
        : <Typography>Sau khi xác nhận, mọi phiên đăng nhập sẽ bị thu hồi.</Typography>}
      {resetting && (
        <PasswordField label="Mật khẩu mới" required fullWidth autoComplete="new-password" value={password}
          onChange={(event) => { setPassword(event.target.value); setProblem(''); }} error={Boolean(problem)}
          helperText={problem ? `${problem}. ${PASSWORD_RULE}` : PASSWORD_RULE} />
      )}
    </ConfirmDialog>
  );
}

function AccountDetail({ id, catalog, onChanged }) {
  const { user } = useAuth();
  const state = useLoad(() => apiFetch(`/api/accounts/${id}`), id);
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState(null);
  const account = state.data;
  const self = user.id === id;

  function onSaved(saved, text = `Đã lưu tài khoản ${saved.fullName}.`) {
    setDialog(null);
    setNotice({ severity: 'success', text });
    state.reload();
    onChanged();
  }
  function onStale() {
    setDialog(null);
    setNotice({ severity: 'warning', text: 'Tài khoản vừa được sửa ở nơi khác. Đã tải lại thông tin mới, hãy kiểm tra rồi thực hiện lại.' });
    state.reload();
    onChanged();
  }

  return (
    <LoadState {...state}>
      {account && (
        <Stack spacing={2}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="h6" component="h2">{account.fullName}</Typography>
            <StatusLabel status={account.status} />
          </Stack>
          {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)}>{notice.text}</Alert>}
          <InfoList rows={[
            ['Email', account.email], ['Số điện thoại', account.phone], ['Đơn vị', account.defaultUnitName || 'Chưa ghi'],
            ['Tạo lúc', formatDateTime(account.createdAt)],
          ]} />
          <div><Button onClick={() => setDialog('edit')}>Sửa thông tin</Button></div>
          {self
            ? <Alert severity="info">Đây là tài khoản bạn đang dùng nên không thể tự đổi quyền hoặc tự khóa.</Alert>
            : (
              <>
                {catalog.loading ? <Typography>Đang tải danh sách tòa…</Typography>
                  : <RoleForm key={account.version} account={account} catalog={catalog} onSaved={onSaved} onStale={onStale} />}
                <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', borderTop: 1, borderColor: 'divider', pt: 2 }}>
                  {account.status === 'ACTIVE'
                    ? <Button variant="outlined" color="error" onClick={() => setDialog('lock')}>Khóa tài khoản</Button>
                    : <Button variant="outlined" onClick={() => setDialog('unlock')}>Mở khóa tài khoản</Button>}
                  <Button variant="outlined" onClick={() => setDialog('reset-password')}>Đặt lại mật khẩu</Button>
                </Stack>
              </>
            )}
          {dialog === 'edit' && <AccountForm account={account} catalog={catalog} onSaved={onSaved} onStale={onStale} onClose={() => setDialog(null)} />}
          {ACTIONS[dialog] && <ActionDialog action={dialog} account={account} onSaved={onSaved} onStale={onStale} onClose={() => setDialog(null)} />}
        </Stack>
      )}
    </LoadState>
  );
}

export function AccountsPage() {
  const [query, setQuery] = useState('');
  const url = useDebounced(withQuery('/api/accounts', { query: query.trim() }));
  const state = useLoad(() => apiFetch(url), url);
  const catalog = useCatalog();
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);
  const items = state.data?.items ?? [];

  return (
    <>
      <PageHeader title="Quản lý tài khoản">
        <Button variant="contained" onClick={() => setCreating(true)}>Tạo tài khoản nội bộ</Button>
      </PageHeader>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 3fr) minmax(0, 2fr)' }, gap: 3, alignItems: 'start' }}>
        <Stack spacing={2}>
          <Field label="Tìm tài khoản theo tên hoặc email" value={query} onChange={setQuery} sx={{ bgcolor: 'background.paper' }} />
          <LoadState {...state}>
            <DataTable label="Danh sách tài khoản" columns={['Tài khoản', 'Vai trò', 'Trạng thái', 'Mở']}
              rows={items.map((account) => ({
                key: account.id,
                cells: [
                  <><strong>{account.fullName}</strong><Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{account.email}</Typography></>,
                  ROLES[account.role], <StatusLabel key="status" status={account.status} />,
                  <Button key="open" onClick={() => setOpenId(account.id)} aria-label={`Mở ${account.fullName}`}>Mở</Button>,
                ],
              }))} />
            {!items.length && <Typography sx={{ mt: 2 }}>Không có tài khoản khớp nội dung tìm.</Typography>}
          </LoadState>
        </Stack>
        <Paper component="section" variant="outlined" sx={{ p: 3 }} aria-label="Chi tiết tài khoản">
          {openId
            ? <AccountDetail key={openId} id={openId} catalog={catalog} onChanged={state.reload} />
            : <Typography color="text.secondary">Chọn “Mở” ở một tài khoản để xem thông tin và phân quyền.</Typography>}
        </Paper>
      </Box>
      {creating && (
        <AccountForm catalog={catalog} onClose={() => setCreating(false)}
          onSaved={(account) => { setCreating(false); setOpenId(account.id); state.reload(); }} />
      )}
    </>
  );
}
